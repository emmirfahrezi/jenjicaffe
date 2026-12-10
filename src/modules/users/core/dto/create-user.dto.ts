import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  MinLength,
  IsInt,
  IsBoolean,
  IsOptional,
  IsEnum,
  Matches,
} from 'class-validator';
import { Station } from '@prisma/client';

export class CreateUserDto {
  @ApiProperty({ example: 'headkitchen@jenjicafe.com' })
  @IsEmail({}, { message: 'Please provide a valid email address' })
  @IsNotEmpty({ message: 'Email is required' })
  email: string;

  @ApiProperty({ example: 'password123' })
  @IsString()
  @IsNotEmpty({ message: 'Password is required' })
  @MinLength(6, { message: 'Password must be at least 6 characters long' })
  password: string;

  @ApiProperty({ example: 'Chef' })
  @IsString()
  @IsNotEmpty({ message: 'First name is required' })
  first_name: string;

  @ApiProperty({ example: 'Kitchen' })
  @IsString()
  @IsNotEmpty({ message: 'Last name is required' })
  last_name: string;

  @ApiProperty({ example: 3, description: 'Position ID' })
  @IsInt({ message: 'Position ID must be an integer' })
  @IsNotEmpty({ message: 'Position ID is required' })
  position_id: number;

  @ApiPropertyOptional({
    enum: Station,
    description: 'Override station (defaults to Position default_station)',
  })
  @IsEnum(Station)
  @IsOptional()
  station?: Station;

  @ApiPropertyOptional({
    example: '333333',
    description: 'Optional 6-digit numeric PIN for void authorization',
  })
  @IsString()
  @Matches(/^\d{6}$/, { message: 'PIN must be exactly 6 numeric digits' })
  @IsOptional()
  pin?: string;

  @ApiPropertyOptional({ example: true, default: true })
  @IsBoolean()
  @IsOptional()
  is_active?: boolean = true;
}
