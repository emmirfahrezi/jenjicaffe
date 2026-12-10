import { ApiProperty } from '@nestjs/swagger';
import { Station } from '@prisma/client';

export class AuthResponseDto {
  @ApiProperty()
  user: {
    id: number;
    email: string;
    first_name: string;
    last_name: string;
    station: Station;
    has_pin: boolean;
    position: {
      id: number;
      code: string;
      name: string;
    };
    permissions: string[];
  };
}

export interface AuthTokensResult extends AuthResponseDto {
  access_token: string;
  refresh_token: string;
}
