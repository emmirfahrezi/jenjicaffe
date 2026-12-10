import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Station } from '@prisma/client';
import { StationGuard } from './station.guard';

describe('StationGuard', () => {
  let guard: StationGuard;
  let reflector: jest.Mocked<Reflector>;

  const buildContext = (user?: any): ExecutionContext =>
    ({
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    reflector = {
      getAllAndOverride: jest.fn(),
    } as unknown as jest.Mocked<Reflector>;
    guard = new StationGuard(reflector);
  });

  it('allows public routes without checking station', () => {
    reflector.getAllAndOverride.mockReturnValueOnce(true);
    expect(guard.canActivate(buildContext())).toBe(true);
  });

  it('allows Owner/Management (Station.ALL) across any required station', () => {
    reflector.getAllAndOverride
      .mockReturnValueOnce(false) // isPublic
      .mockReturnValueOnce([Station.KITCHEN]); // requiredStations

    const ctx = buildContext({ userId: 1, station: Station.ALL });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('allows Head Kitchen on KITCHEN routes and blocks on BAR routes', () => {
    reflector.getAllAndOverride
      .mockReturnValueOnce(false)
      .mockReturnValueOnce([Station.KITCHEN]);
    expect(guard.canActivate(buildContext({ userId: 3, station: Station.KITCHEN }))).toBe(true);

    reflector.getAllAndOverride
      .mockReturnValueOnce(false)
      .mockReturnValueOnce([Station.BAR]);
    expect(() =>
      guard.canActivate(buildContext({ userId: 3, station: Station.KITCHEN })),
    ).toThrow(ForbiddenException);
  });

  it('blocks Staff (Station.NONE) on station-restricted routes', () => {
    reflector.getAllAndOverride
      .mockReturnValueOnce(false)
      .mockReturnValueOnce([Station.KITCHEN, Station.BAR]);

    expect(() =>
      guard.canActivate(buildContext({ userId: 5, station: Station.NONE })),
    ).toThrow(ForbiddenException);
  });
});
