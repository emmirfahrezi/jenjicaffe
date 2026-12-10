import { Station } from '@prisma/client';

export interface JwtPayload {
  userId: number;
  email: string;
  positionId: number;
  positionCode: string;
  positionName: string;
  station: Station;
  permissions: string[];
}
