import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { BillingMode, OrderType, PaymentMethod } from '@prisma/client';

export class OrderItemInputDto {
  @ApiProperty({ description: 'Menu Item UUID' })
  @IsUUID()
  @IsNotEmpty()
  menu_item_id: string;

  @ApiProperty({ example: 2 })
  @IsInt()
  @Min(1)
  quantity: number;

  @ApiPropertyOptional({ example: 'Less sugar, less ice' })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class OrderPaymentInputDto {
  @ApiPropertyOptional({ description: 'Idempotency UUID for payment' })
  @IsUUID()
  @IsOptional()
  client_payment_id?: string;

  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.CASH })
  @IsEnum(PaymentMethod)
  method: PaymentMethod;

  @ApiPropertyOptional({
    example: 100000,
    description: 'Uang tunai diterima dari pelanggan (wajib jika method = CASH)',
  })
  @IsInt()
  @Min(0)
  @IsOptional()
  cash_received?: number;
}

export class CreatePosOrderDto {
  @ApiPropertyOptional({ description: 'Client-generated UUID (Idempotency Key)' })
  @IsUUID()
  @IsOptional()
  client_order_id?: string;

  @ApiPropertyOptional({ description: 'Table UUID (required for DINE_IN)' })
  @IsUUID()
  @IsOptional()
  table_id?: string;

  @ApiPropertyOptional({ example: 'Raka' })
  @IsString()
  @IsOptional()
  customer_name?: string;

  @ApiProperty({ enum: OrderType, default: OrderType.DINE_IN })
  @IsEnum(OrderType)
  order_type: OrderType = OrderType.DINE_IN;

  @ApiProperty({ enum: BillingMode, default: BillingMode.PAY_FIRST })
  @IsEnum(BillingMode)
  billing_mode: BillingMode = BillingMode.PAY_FIRST;

  @ApiPropertyOptional({ example: 0, description: 'Manual discount in integer IDR' })
  @IsInt()
  @Min(0)
  @IsOptional()
  discount_amount?: number = 0;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiProperty({ type: [OrderItemInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OrderItemInputDto)
  items: OrderItemInputDto[];

  @ApiPropertyOptional({
    type: OrderPaymentInputDto,
    description: 'Wajib diisi jika billing_mode = PAY_FIRST',
  })
  @ValidateNested()
  @Type(() => OrderPaymentInputDto)
  @IsOptional()
  payment?: OrderPaymentInputDto;
}

export class AddOrderItemsDto {
  @ApiProperty({ type: [OrderItemInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OrderItemInputDto)
  items: OrderItemInputDto[];
}

export class MoveTableDto {
  @ApiProperty({ description: 'Target available Table UUID' })
  @IsUUID()
  @IsNotEmpty()
  target_table_id: string;
}

export class PayOrderDto extends OrderPaymentInputDto {}

export class CreatePublicQrOrderDto {
  @ApiPropertyOptional({ example: 'Raka' })
  @IsString()
  @IsOptional()
  customer_name?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiProperty({ type: [OrderItemInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OrderItemInputDto)
  items: OrderItemInputDto[];
}
