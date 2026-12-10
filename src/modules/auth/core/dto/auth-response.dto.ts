import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Station } from '@prisma/client';

export class AuthResponseDto {
  @ApiProperty()
  access_token: string;

  @ApiPropertyOptional()
  refresh_token?: string;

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
