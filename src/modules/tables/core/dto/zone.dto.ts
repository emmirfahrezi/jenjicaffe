import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ZoneType } from '@prisma/client';
import { IsBoolean, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';

export class CreateZoneDto {
  @ApiProperty({ example: 'Area Non-Smoking Indoor' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ enum: ZoneType, example: ZoneType.NON_SMOKING })
  @IsEnum(ZoneType)
  type: ZoneType;

  @ApiPropertyOptional({ example: 'Ruangan ber-AC bebas asap rokok' })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ example: 1, default: 0 })
  @IsInt()
  @Min(0)
  @IsOptional()
  sort_order?: number;
}

export class UpdateZoneDto {
  @ApiPropertyOptional({ example: 'Area Non-Smoking Lantai 1' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ enum: ZoneType })
  @IsEnum(ZoneType)
  @IsOptional()
  type?: ZoneType;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional()
  @IsInt()
  @Min(0)
  @IsOptional()
  sort_order?: number;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  is_active?: boolean;
}
