import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Station } from '@prisma/client';
import * as crypto from 'crypto';
import type { StringValue } from 'ms';
import { PrismaService } from '../../common/prisma/prisma.service';
import { PasswordUtil } from '../../common/utils/password.util';
import { PinUtil } from '../../common/utils/pin.util';
import { PERMISSIONS } from '../../common/constants/permissions.constant';
import { LoginDto } from './core/dto/login.dto';
import { RegisterDto } from './core/dto/register.dto';
import { AuthResponseDto, AuthTokensResult } from './core/dto/auth-response.dto';
import { OfflineApproverDto } from './core/dto/pin-auth.dto';
import { JwtPayload } from './core/interfaces/jwt-payload.interface';

export interface VerifiedApprover {
  approver_id: number;
  full_name: string;
  email: string;
  position_code: string;
  station: Station;
}

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  private async issueTokens(
    user: {
      id: number;
      email: string;
      first_name: string;
      last_name: string;
      station: Station;
      pin_hash: string | null;
      position: { id: number; code: string; name: string };
    },
    permissions: string[],
    deviceId?: string,
  ): Promise<AuthTokensResult> {
    const payload: JwtPayload = {
      userId: user.id,
      email: user.email,
      positionId: user.position.id,
      positionCode: user.position.code,
      positionName: user.position.name,
      station: user.station,
      permissions,
    };

    const access_token = this.jwtService.sign(payload);
    const refreshSecret = this.configService.get<string>('jwt.refreshSecret');
    const refreshExpiresIn = this.configService.get<string>('jwt.refreshExpiresIn', '30d');

    const refresh_token = this.jwtService.sign(
      { userId: user.id, email: user.email, type: 'refresh' },
      {
        secret: refreshSecret,
        expiresIn: refreshExpiresIn as StringValue,
      },
    );

    // Persist refresh token hash for revocation & rotation
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await this.prisma.refreshToken.create({
      data: {
        user_id: user.id,
        token_hash: this.hashToken(refresh_token),
        device_id: deviceId ?? null,
        expires_at: expiresAt,
      },
    });

    return {
      access_token,
      refresh_token,
      user: {
        id: user.id,
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
        station: user.station,
        has_pin: Boolean(user.pin_hash),
        position: {
          id: user.position.id,
          code: user.position.code,
          name: user.position.name,
        },
        permissions,
      },
    };
  }

  async login(loginDto: LoginDto, deviceId?: string): Promise<AuthTokensResult> {
    const { email, password } = loginDto;

    const user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        position: {
          include: {
            position_permissions: {
              include: {
                permission: true,
              },
            },
          },
        },
      },
    });

    if (!user || user.deleted_at) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!user.is_active) {
      throw new UnauthorizedException('Account is inactive');
    }

    const isPasswordValid = await PasswordUtil.compare(password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const permissions = user.position.position_permissions.map(
      (pp) => pp.permission.name,
    );

    return this.issueTokens(user, permissions, deviceId);
  }

  async refresh(refreshToken: string, deviceId?: string): Promise<AuthTokensResult> {
    const refreshSecret = this.configService.get<string>('jwt.refreshSecret');
    let decoded: { userId: number; type?: string };

    try {
      decoded = this.jwtService.verify(refreshToken, { secret: refreshSecret });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const tokenHash = this.hashToken(refreshToken);
    const storedToken = await this.prisma.refreshToken.findFirst({
      where: {
        user_id: decoded.userId,
        token_hash: tokenHash,
        revoked_at: null,
        expires_at: { gt: new Date() },
      },
    });

    if (!storedToken) {
      throw new UnauthorizedException('Refresh token has been revoked or expired');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: decoded.userId },
      include: {
        position: {
          include: {
            position_permissions: {
              include: {
                permission: true,
              },
            },
          },
        },
      },
    });

    if (!user || !user.is_active || user.deleted_at) {
      throw new UnauthorizedException('Account is inactive');
    }

    // Revoke previous refresh token (rotation)
    await this.prisma.refreshToken.update({
      where: { id: storedToken.id },
      data: { revoked_at: new Date() },
    });

    const permissions = user.position.position_permissions.map(
      (pp) => pp.permission.name,
    );

    return this.issueTokens(user, permissions, deviceId ?? storedToken.device_id ?? undefined);
  }

  async logout(userId: number, refreshToken?: string, deviceId?: string): Promise<void> {
    if (refreshToken) {
      await this.prisma.refreshToken.updateMany({
        where: {
          user_id: userId,
          token_hash: this.hashToken(refreshToken),
          revoked_at: null,
        },
        data: { revoked_at: new Date() },
      });
      return;
    }

    await this.prisma.refreshToken.updateMany({
      where: {
        user_id: userId,
        ...(deviceId ? { device_id: deviceId } : {}),
        revoked_at: null,
      },
      data: { revoked_at: new Date() },
    });
  }

  async register(registerDto: RegisterDto): Promise<AuthResponseDto> {
    const { email, password, first_name, last_name, position_id } = registerDto;

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw new ConflictException('Email already exists');
    }

    const position = await this.prisma.position.findUnique({
      where: { id: position_id },
      include: {
        position_permissions: {
          include: {
            permission: true,
          },
        },
      },
    });

    if (!position) {
      throw new BadRequestException('Invalid position ID');
    }

    const hashedPassword = await PasswordUtil.hash(password);

    const user = await this.prisma.user.create({
      data: {
        email,
        password: hashedPassword,
        first_name,
        last_name,
        position_id,
        station: position.default_station,
      },
      include: {
        position: {
          include: {
            position_permissions: {
              include: {
                permission: true,
              },
            },
          },
        },
      },
    });

    const permissions = user.position.position_permissions.map(
      (pp) => pp.permission.name,
    );

    return {
      user: {
        id: user.id,
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
        station: user.station,
        has_pin: Boolean(user.pin_hash),
        position: {
          id: user.position.id,
          code: user.position.code,
          name: user.position.name,
        },
        permissions,
      },
    };
  }

  async getOfflineApprovers(): Promise<OfflineApproverDto[]> {
    const approverPermissions = [
      PERMISSIONS.VOID.APPROVE_ALL,
      PERMISSIONS.VOID.APPROVE_KITCHEN,
      PERMISSIONS.VOID.APPROVE_BAR,
    ];

    const users = await this.prisma.user.findMany({
      where: {
        is_active: true,
        deleted_at: null,
        pin_hash: { not: null },
        pin_salt: { not: null },
        offline_pin_verifier: { not: null },
        position: {
          position_permissions: {
            some: {
              permission: {
                name: { in: approverPermissions },
              },
            },
          },
        },
      },
      include: {
        position: {
          include: {
            position_permissions: {
              include: {
                permission: true,
              },
            },
          },
        },
      },
    });

    return users.map((u) => {
      const perms = new Set(u.position.position_permissions.map((pp) => pp.permission.name));
      const canAll = perms.has(PERMISSIONS.VOID.APPROVE_ALL);
      return {
        user_id: u.id,
        full_name: `${u.first_name} ${u.last_name}`.trim(),
        position_code: u.position.code,
        station: u.station,
        can_approve_all: canAll,
        can_approve_kitchen: canAll || perms.has(PERMISSIONS.VOID.APPROVE_KITCHEN),
        can_approve_bar: canAll || perms.has(PERMISSIONS.VOID.APPROVE_BAR),
        pin_salt: u.pin_salt!,
        offline_pin_verifier: u.offline_pin_verifier!,
        pbkdf2_iterations: PinUtil.PBKDF2_ITERATIONS,
      };
    });
  }

  async verifyApproverPin(
    pin: string,
    requiredStation?: Station,
  ): Promise<VerifiedApprover> {
    if (!PinUtil.isValidFormat(pin)) {
      throw new ForbiddenException('INVALID_APPROVER_PIN: PIN must be 6 numeric digits');
    }

    let allowedPermissions: string[];
    if (requiredStation === Station.KITCHEN) {
      allowedPermissions = [PERMISSIONS.VOID.APPROVE_ALL, PERMISSIONS.VOID.APPROVE_KITCHEN];
    } else if (requiredStation === Station.BAR) {
      allowedPermissions = [PERMISSIONS.VOID.APPROVE_ALL, PERMISSIONS.VOID.APPROVE_BAR];
    } else if (requiredStation === Station.ALL || requiredStation === Station.GENERAL) {
      allowedPermissions = [PERMISSIONS.VOID.APPROVE_ALL];
    } else {
      allowedPermissions = [
        PERMISSIONS.VOID.APPROVE_ALL,
        PERMISSIONS.VOID.APPROVE_KITCHEN,
        PERMISSIONS.VOID.APPROVE_BAR,
      ];
    }

    const candidates = await this.prisma.user.findMany({
      where: {
        is_active: true,
        deleted_at: null,
        pin_hash: { not: null },
        position: {
          position_permissions: {
            some: {
              permission: {
                name: { in: allowedPermissions },
              },
            },
          },
        },
      },
      include: {
        position: true,
      },
    });

    for (const candidate of candidates) {
      if (candidate.pin_hash && (await PinUtil.comparePin(pin, candidate.pin_hash))) {
        return {
          approver_id: candidate.id,
          full_name: `${candidate.first_name} ${candidate.last_name}`.trim(),
          email: candidate.email,
          position_code: candidate.position.code,
          station: candidate.station,
        };
      }
    }

    throw new ForbiddenException(
      'INVALID_APPROVER_PIN: PIN salah atau tidak memiliki wewenang otorisasi untuk divisi ini',
    );
  }
}
