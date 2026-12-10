import {
  Controller,
  Post,
  Get,
  Body,
  Headers,
  HttpCode,
  HttpStatus,
  UseGuards,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import { AuthService } from '../../auth.service';
import { LoginDto } from '../../core/dto/login.dto';
import { RegisterDto } from '../../core/dto/register.dto';
import { AuthResponseDto } from '../../core/dto/auth-response.dto';
import {
  OfflineApproverDto,
  RefreshTokenDto,
  VerifyPinDto,
} from '../../core/dto/pin-auth.dto';
import { Public } from '@common/decorators/public.decorator';
import { Permissions } from '@common/decorators/permissions.decorator';
import { GetUser } from '@common/decorators/get-user.decorator';
import { ApiSuccessResponse } from '@common/decorators/api-response.decorator';
import { PERMISSIONS } from '@common/constants/permissions.constant';
import { JwtAuthGuard } from '@common/guards/jwt-auth.guard';
import { PermissionsGuard } from '@common/guards/permissions.guard';
import { JwtPayload } from '../../core/interfaces/jwt-payload.interface';

@ApiTags('Authentication')
@Controller({ path: 'auth', version: '1' })
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'User login (returns Bearer token & sets HttpOnly cookie)' })
  @ApiHeader({ name: 'x-device-id', required: false, description: 'POS PWA device identifier' })
  @ApiSuccessResponse(AuthResponseDto)
  @ApiResponse({ status: 401, description: 'Invalid credentials' })
  async login(
    @Body() loginDto: LoginDto,
    @Headers('x-device-id') deviceId: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const authResponse = await this.authService.login(loginDto, deviceId);
    res.cookie('Authentication', authResponse.access_token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    return authResponse;
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate refresh token and issue a fresh access token' })
  @ApiHeader({ name: 'x-device-id', required: false, description: 'POS PWA device identifier' })
  @ApiSuccessResponse(AuthResponseDto)
  @ApiResponse({ status: 401, description: 'Invalid or revoked refresh token' })
  async refresh(
    @Body() body: RefreshTokenDto,
    @Headers('x-device-id') deviceId: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const authResponse = await this.authService.refresh(body.refresh_token, deviceId);
    res.cookie('Authentication', authResponse.access_token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    return authResponse;
  }

  @Post('register')
  @ApiBearerAuth()
  @Permissions(PERMISSIONS.USER.ADD)
  @ApiOperation({ summary: 'Register new staff account (Admin/Management only)' })
  @ApiSuccessResponse(AuthResponseDto)
  @ApiResponse({ status: 409, description: 'Email already exists' })
  async register(@Body() registerDto: RegisterDto): Promise<AuthResponseDto> {
    return this.authService.register(registerDto);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current authenticated user profile, station & permissions' })
  async me(@GetUser() user: JwtPayload) {
    return user;
  }

  @Get('offline-approvers')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get safe PBKDF2 offline PIN verifiers for POS PWA void authorization',
  })
  async getOfflineApprovers(): Promise<OfflineApproverDto[]> {
    return this.authService.getOfflineApprovers();
  }

  @Post('verify-pin')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify 6-digit supervisor PIN for station-scoped void authorization' })
  @ApiResponse({ status: 403, description: 'Invalid PIN or insufficient station authority' })
  async verifyPin(@Body() dto: VerifyPinDto) {
    return this.authService.verifyApproverPin(dto.pin, dto.required_station);
  }

  @Post('logout')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'User logout and revoke refresh token' })
  @ApiHeader({ name: 'x-device-id', required: false, description: 'POS PWA device identifier' })
  @ApiResponse({ status: 200, description: 'Logout successful' })
  async logout(
    @GetUser() user: JwtPayload,
    @Headers('x-device-id') deviceId: string | undefined,
    @Body() body: Partial<RefreshTokenDto> | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logout(user.userId, body?.refresh_token, deviceId);
    res.cookie('Authentication', '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      expires: new Date(0),
    });
    return { message: 'Logout successful' };
  }
}
