import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class MidtransWebhookDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  order_id: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  status_code: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  gross_amount: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  signature_key: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  transaction_status: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  transaction_id?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  fraud_status?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  payment_type?: string;
}
