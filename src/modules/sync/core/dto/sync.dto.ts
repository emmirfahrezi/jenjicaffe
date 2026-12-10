import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsObject,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';

export enum SyncEventType {
  SHIFT_OPEN = 'SHIFT_OPEN',
  ORDER_CREATE = 'ORDER_CREATE',
  ORDER_VOID = 'ORDER_VOID',
  SHIFT_CLOSE = 'SHIFT_CLOSE',
}

export class SyncEventDto {
  @ApiProperty({ description: 'Unique client event UUID' })
  @IsUUID()
  @IsNotEmpty()
  event_id: string;

  @ApiProperty({ enum: SyncEventType })
  @IsEnum(SyncEventType)
  type: SyncEventType;

  @ApiProperty({ example: '2026-12-11T04:10:00.000Z' })
  @IsDateString()
  client_created_at: string;

  @ApiProperty({ type: Object })
  @IsObject()
  payload: Record<string, any>;
}

export class SyncBatchDto {
  @ApiProperty({ example: 'POS-TABLET-01' })
  @IsString()
  @IsNotEmpty()
  device_id: string;

  @ApiProperty({ type: [SyncEventDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SyncEventDto)
  events: SyncEventDto[];
}

export interface SyncEventResult {
  event_id: string;
  type: SyncEventType;
  status: 'SYNCED' | 'ALREADY_SYNCED' | 'SYNCED_WITH_CONFLICT' | 'FAILED';
  server_id: string | null;
  order_number?: string | null;
  conflict_note?: string | null;
  error?: string | null;
}
