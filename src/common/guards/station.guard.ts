import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Station } from '@prisma/client';
import { STATIONS_KEY } from '@common/decorators/stations.decorator';
import { IS_PUBLIC_KEY } from '@common/decorators/public.decorator';
import { JwtPayload } from '@modules/auth/core/interfaces/jwt-payload.interface';

@Injectable()
export class StationGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const requiredStations = this.reflector.getAllAndOverride<Station[]>(STATIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredStations || requiredStations.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user: JwtPayload | undefined = request.user;

    if (!user) {
      throw new ForbiddenException('User not authenticated');
    }

    // Owner & Management (Station.ALL) have cross-station access
    if (user.station === Station.ALL) {
      return true;
    }

    if (!requiredStations.includes(user.station)) {
      throw new ForbiddenException(
        `Station access denied. Required station: ${requiredStations.join(', ')}`,
      );
    }

    return true;
  }
}
