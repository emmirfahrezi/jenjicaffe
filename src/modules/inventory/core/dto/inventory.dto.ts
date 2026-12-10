import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Station } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class CreateRawMaterialDto {
  @ApiProperty({ example: 'RM-BAR-003' })
  @IsString()
  @IsNotEmpty()
  sku: string;

  @ApiProperty({ example: 'Sirup Vanilla 750ml' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ enum: Station, example: Station.BAR })
  @IsEnum(Station)
  station: Station;

  @ApiProperty({ example: 'botol' })
  @IsString()
  @IsNotEmpty()
  unit: string;

  @ApiPropertyOptional({ example: 5, default: 0 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  current_stock?: number = 0;

  @ApiPropertyOptional({ example: 2, default: 0 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  min_stock_threshold?: number = 0;

  @ApiPropertyOptional({ example: 125000, description: 'Last unit cost in integer IDR' })
  @IsInt()
  @Min(0)
  @IsOptional()
  last_unit_cost?: number = 0;
}

export class UpdateRawMaterialDto {
  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  unit?: string;

  @ApiPropertyOptional()
  @IsNumber()
  @Min(0)
  @IsOptional()
  min_stock_threshold?: number;

  @ApiPropertyOptional()
  @IsInt()
  @Min(0)
  @IsOptional()
  last_unit_cost?: number;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  is_active?: boolean;
}

export enum MaterialAdjustMode {
  USAGE = 'USAGE',
  ADD = 'ADD',
  OPNAME_SET = 'OPNAME_SET',
}

export class AdjustRawMaterialDto {
  @ApiProperty({ enum: MaterialAdjustMode, example: MaterialAdjustMode.USAGE })
  @IsEnum(MaterialAdjustMode)
  mode: MaterialAdjustMode;

  @ApiProperty({ example: 1.5, description: 'Quantity used, added, or exact physical count' })
  @IsNumber()
  @Min(0)
  quantity: number;

  @ApiPropertyOptional({ example: 'Pemakaian shift pagi & sore' })
  @IsString()
  @IsOptional()
  notes?: string;
}
