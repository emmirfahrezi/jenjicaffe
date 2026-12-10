import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { VoidReasonCategory, VoidScope, VoidStockAction } from '@prisma/client';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Min,
} from 'class-validator';

export class ExecuteVoidDto {
  @ApiPropertyOptional({ description: 'Client-generated UUID for idempotency' })
  @IsUUID()
  @IsOptional()
  client_void_id?: string;

  @ApiProperty({ enum: VoidScope, example: VoidScope.ITEM })
  @IsEnum(VoidScope)
  void_scope: VoidScope;

  @ApiPropertyOptional({ description: 'Wajib diisi jika void_scope = ITEM' })
  @IsUUID()
  @IsOptional()
  order_item_id?: string;

  @ApiPropertyOptional({ example: 1, description: 'Jumlah qty item yang di-void (wajib untuk ITEM)' })
  @IsInt()
  @Min(1)
  @IsOptional()
  quantity_voided?: number;

  @ApiProperty({
    enum: VoidStockAction,
    example: VoidStockAction.WASTE,
    description: 'RETURN_STOCK (belum dibuat -> stok kembali) atau WASTE (sudah dibuat/rusak -> catat kerugian)',
  })
  @IsEnum(VoidStockAction)
  stock_action: VoidStockAction;

  @ApiProperty({ enum: VoidReasonCategory, example: VoidReasonCategory.QUALITY_ISSUE })
  @IsEnum(VoidReasonCategory)
  reason_category: VoidReasonCategory;

  @ApiPropertyOptional({ example: 'Minuman tumpah sebelum diantar ke meja' })
  @IsString()
  @IsOptional()
  reason_notes?: string;

  @ApiProperty({ example: '444444', description: 'PIN 6 digit atasan (Head Kitchen / Head Bar / Owner)' })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{6}$/, { message: 'approver_pin must be exactly 6 numeric digits' })
  approver_pin: string;
}
