import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { Station } from '@prisma/client';

export class PurchaseOrderItemInputDto {
  @ApiPropertyOptional({ description: 'Raw Material UUID (for bahan baku)' })
  @IsUUID()
  @IsOptional()
  raw_material_id?: string;

  @ApiPropertyOptional({ description: 'Menu Item UUID (for supplier-delivered Limited Item)' })
  @IsUUID()
  @IsOptional()
  menu_item_id?: string;

  @ApiPropertyOptional({ example: 'Biji Kopi Arabika' })
  @IsString()
  @IsOptional()
  item_name?: string;

  @ApiProperty({ example: 5 })
  @IsNumber()
  @Min(0.01)
  quantity: number;

  @ApiProperty({ example: 'kg' })
  @IsString()
  @IsNotEmpty()
  unit: string;

  @ApiProperty({ example: 240000, description: 'Unit price in integer IDR' })
  @IsInt()
  @Min(0)
  unit_price: number;
}

export class CreatePurchaseOrderDto {
  @ApiProperty({ enum: Station, example: Station.BAR })
  @IsEnum(Station)
  station: Station;

  @ApiProperty({ example: 'PT Roastery Nusantara' })
  @IsString()
  @IsNotEmpty()
  supplier_name: string;

  @ApiPropertyOptional({ example: 'Restock mingguan biji kopi & susu' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiProperty({ type: [PurchaseOrderItemInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderItemInputDto)
  items: PurchaseOrderItemInputDto[];
}

export enum PoApprovalDecision {
  APPROVE = 'APPROVE',
  REJECT = 'REJECT',
}

export class ApprovePurchaseOrderDto {
  @ApiProperty({ enum: PoApprovalDecision, example: PoApprovalDecision.APPROVE })
  @IsEnum(PoApprovalDecision)
  decision: PoApprovalDecision;

  @ApiPropertyOptional({ example: 'Disetujui karena akhir pekan ramai' })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class ReceivePurchaseOrderDto {
  @ApiPropertyOptional({ example: 'https://storage.jenjicafe.com/receipts/po-001.jpg' })
  @IsString()
  @IsOptional()
  receipt_image_url?: string;

  @ApiPropertyOptional({ example: 'Barang diterima lengkap kondisi baik' })
  @IsString()
  @IsOptional()
  notes?: string;
}
