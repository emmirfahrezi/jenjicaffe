import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsString,
  MinLength,
  IsBoolean,
  IsOptional,
  IsEnum,
  Matches,
} from 'class-validator';
import { Station } from '@prisma/client';

export class UpdateUserDto {
  @ApiPropertyOptional({ example: 'headkitchen@jenjicafe.com' })
  @IsEmail({}, { message: 'Please provide a valid email address' })
  @IsOptional()
  email?: string;

  @ApiPropertyOptional({ example: 'newpassword123' })
  @IsString()
  @MinLength(6, { message: 'Password must be at least 6 characters long' })
  @IsOptional()
  password?: string;

  @ApiPropertyOptional({ example: 'Chef' })
  @IsString()
  @IsOptional()
  first_name?: string;

  @ApiPropertyOptional({ example: 'Kitchen' })
  @IsString()
  @IsOptional()
  last_name?: string;

  @ApiPropertyOptional({ enum: Station })
  @IsEnum(Station)
  @IsOptional()
  station?: Station;

  @ApiPropertyOptional({
    example: '654321',
    description: 'Reset 6-digit numeric authorization PIN',
  })
  @IsString()
  @Matches(/^\d{6}$/, { message: 'PIN must be exactly 6 numeric digits' })
  @IsOptional()
  pin?: string;

  @ApiPropertyOptional({ example: true })
  @IsBoolean()
  @IsOptional()
  is_active?: boolean;
}
