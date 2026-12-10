import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Station } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';

export class CreateMenuCategoryDto {
  @ApiProperty({ example: 'Signature Coffee' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'signature-coffee' })
  @IsString()
  @IsNotEmpty()
  slug: string;

  @ApiProperty({ enum: Station, example: Station.BAR })
  @IsEnum(Station)
  station: Station;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ default: 0 })
  @IsInt()
  @Min(0)
  @IsOptional()
  sort_order?: number;
}

export class UpdateMenuCategoryDto {
  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  slug?: string;

  @ApiPropertyOptional({ enum: Station })
  @IsEnum(Station)
  @IsOptional()
  station?: Station;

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

export class CreateMenuItemDto {
  @ApiProperty()
  @IsUUID()
  @IsNotEmpty()
  category_id: string;

  @ApiProperty({ example: 'KIT-PAS-002' })
  @IsString()
  @IsNotEmpty()
  sku: string;

  @ApiProperty({ example: 'Pain au Chocolat' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'pain-au-chocolat' })
  @IsString()
  @IsNotEmpty()
  slug: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({ example: 28000, description: 'Price in integer IDR (Rupiah)' })
  @IsInt()
  @Min(0)
  price: number;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  image_url?: string;

  @ApiProperty({ enum: Station, example: Station.KITCHEN })
  @IsEnum(Station)
  station: Station;

  @ApiPropertyOptional({ default: false })
  @IsBoolean()
  @IsOptional()
  is_limited_stock?: boolean = false;

  @ApiPropertyOptional({ default: 0 })
  @IsInt()
  @Min(0)
  @IsOptional()
  current_stock?: number = 0;

  @ApiPropertyOptional({ default: 5 })
  @IsInt()
  @Min(0)
  @IsOptional()
  low_stock_threshold?: number = 5;

  @ApiPropertyOptional({ default: true })
  @IsBoolean()
  @IsOptional()
  is_available?: boolean = true;

  @ApiPropertyOptional({ type: Object })
  @IsObject()
  @IsOptional()
  seo_meta?: Record<string, any>;
}

export class UpdateMenuItemDto {
  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  category_id?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  slug?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ description: 'Price in integer IDR' })
  @IsInt()
  @Min(0)
  @IsOptional()
  price?: number;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  image_url?: string;

  @ApiPropertyOptional({ enum: Station })
  @IsEnum(Station)
  @IsOptional()
  station?: Station;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  is_limited_stock?: boolean;

  @ApiPropertyOptional()
  @IsInt()
  @Min(0)
  @IsOptional()
  low_stock_threshold?: number;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  is_available?: boolean;

  @ApiPropertyOptional({ type: Object })
  @IsObject()
  @IsOptional()
  seo_meta?: Record<string, any>;
}

export enum RestockMode {
  ADD = 'ADD',
  SET = 'SET',
}

export class RestockMenuItemDto {
  @ApiProperty({ enum: RestockMode, default: RestockMode.ADD })
  @IsEnum(RestockMode)
  mode: RestockMode = RestockMode.ADD;

  @ApiProperty({ example: 10, description: 'Quantity to add or exact stock count to set' })
  @IsInt()
  @Min(0)
  quantity: number;

  @ApiPropertyOptional({ example: 'Batch panggang pagi' })
  @IsString()
  @IsOptional()
  notes?: string;
}
