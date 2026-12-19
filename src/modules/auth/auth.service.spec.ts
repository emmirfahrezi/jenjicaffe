import { ForbiddenException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Station } from '@prisma/client';
import { AuthService } from './auth.service';
import { PinUtil } from '../../common/utils/pin.util';
import { PERMISSIONS } from '../../common/constants/permissions.constant';

describe('AuthService (PIN Authorization & Offline Approvers)', () => {
  let service: AuthService;
  let prisma: any;
  let jwtService: jest.Mocked<JwtService>;
  let configService: jest.Mocked<ConfigService>;

  beforeEach(() => {
    prisma = {
      user: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
      },
      refreshToken: {
        create: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
    };
    jwtService = {
      sign: jest.fn().mockReturnValue('mock-token'),
      verify: jest.fn(),
    } as unknown as jest.Mocked<JwtService>;
    configService = {
      get: jest.fn().mockReturnValue('mock-secret'),
    } as unknown as jest.Mocked<ConfigService>;

    service = new AuthService(prisma, jwtService, configService);
  });

  it('approves KITCHEN void when Head Kitchen enters valid 6-digit PIN', async () => {
    const hashed = await PinUtil.hashPin('333333');
    prisma.user.findMany.mockResolvedValue([
      {
        id: 3,
        email: 'headkitchen@jenjicafe.com',
        first_name: 'Chef',
        last_name: 'Kitchen',
        station: Station.KITCHEN,
        pin_hash: hashed.pin_hash,
        position: { code: 'HEAD_KITCHEN' },
      },
    ]);

    const result = await service.verifyApproverPin('333333', Station.KITCHEN);

    expect(result).toEqual({
      approver_id: 3,
      full_name: 'Chef Kitchen',
      email: 'headkitchen@jenjicafe.com',
      position_code: 'HEAD_KITCHEN',
      station: Station.KITCHEN,
    });
    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          position: {
            position_permissions: {
              some: {
                permission: {
                  name: { in: [PERMISSIONS.VOID.APPROVE_ALL, PERMISSIONS.VOID.APPROVE_KITCHEN] },
                },
              },
            },
          },
        }),
      }),
    );
  });

  it('rejects wrong PIN or malformed PIN with ForbiddenException', async () => {
    const hashed = await PinUtil.hashPin('333333');
    prisma.user.findMany.mockResolvedValue([
      {
        id: 3,
        email: 'headkitchen@jenjicafe.com',
        first_name: 'Chef',
        last_name: 'Kitchen',
        station: Station.KITCHEN,
        pin_hash: hashed.pin_hash,
        position: { code: 'HEAD_KITCHEN' },
      },
    ]);

    await expect(service.verifyApproverPin('999999', Station.KITCHEN)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.verifyApproverPin('123', Station.KITCHEN)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('returns offline approvers with PBKDF2 verifier and NEVER leaks pin_hash', async () => {
    const hashed = await PinUtil.hashPin('444444');
    prisma.user.findMany.mockResolvedValue([
      {
        id: 4,
        first_name: 'Head',
        last_name: 'Barista',
        station: Station.BAR,
        pin_hash: hashed.pin_hash,
        pin_salt: hashed.pin_salt,
        offline_pin_verifier: hashed.offline_pin_verifier,
        position: {
          code: 'HEAD_BAR',
          position_permissions: [
            { permission: { name: PERMISSIONS.VOID.APPROVE_BAR } },
          ],
        },
      },
    ]);

    const approvers = await service.getOfflineApprovers();
    expect(approvers).toHaveLength(1);
    expect(approvers[0].can_approve_bar).toBe(true);
    expect(approvers[0].can_approve_kitchen).toBe(false);
    expect(approvers[0].can_approve_all).toBe(false);
    expect((approvers[0] as any).pin_hash).toBeUndefined();
  });
});
