import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsOptional, IsString, Matches } from 'class-validator';
import { Station } from '@prisma/client';

export class VerifyPinDto {
  @ApiProperty({ example: '333333', description: '6-digit numeric authorization PIN' })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{6}$/, { message: 'PIN must be exactly 6 numeric digits' })
  pin: string;

  @ApiPropertyOptional({
    enum: Station,
    example: Station.KITCHEN,
    description: 'Target station required for authorization (KITCHEN, BAR, or ALL for full order void)',
  })
  @IsEnum(Station)
  @IsOptional()
  required_station?: Station;
}

export class RefreshTokenDto {
  @ApiPropertyOptional({
    description: 'Optional fallback refresh token (automatically read from HttpOnly Refresh cookie)',
  })
  @IsString()
  @IsOptional()
  refresh_token?: string;
}

export class OfflineApproverDto {
  @ApiProperty()
  user_id: number;

  @ApiProperty()
  full_name: string;

  @ApiProperty()
  position_code: string;

  @ApiProperty({ enum: Station })
  station: Station;

  @ApiProperty()
  can_approve_all: boolean;

  @ApiProperty()
  can_approve_kitchen: boolean;

  @ApiProperty()
  can_approve_bar: boolean;

  @ApiProperty()
  pin_salt: string;

  @ApiProperty()
  offline_pin_verifier: string;

  @ApiProperty()
  pbkdf2_iterations: number;
}
