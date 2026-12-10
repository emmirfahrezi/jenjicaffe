import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';

export class OpenShiftDto {
  @ApiPropertyOptional({ description: 'Client-generated UUID for idempotency / offline sync' })
  @IsUUID()
  @IsOptional()
  client_shift_id?: string;

  @ApiPropertyOptional({
    example: 200000,
    description: 'Modal awal laci (float) dalam integer Rupiah. Default Rp 200.000',
  })
  @IsInt()
  @Min(0)
  @IsOptional()
  opening_cash?: number;

  @ApiPropertyOptional({ example: 'Modal awal buka shift pagi' })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class PettyCashOutDto {
  @ApiProperty({ example: 20000, description: 'Nominal kas keluar dari laci (integer IDR)' })
  @IsInt()
  @Min(1)
  amount: number;

  @ApiProperty({ example: 'Beli es batu kristal darurat 2 kantong' })
  @IsString()
  @IsNotEmpty()
  description: string;
}

export class CloseShiftDto {
  @ApiProperty({
    example: 1030000,
    description: 'Uang tunai fisik yang dihitung kasir di laci saat tutup shift (integer IDR)',
  })
  @IsInt()
  @Min(0)
  actual_closing_cash: number;

  @ApiPropertyOptional({
    example: 'Kas sesuai dengan perhitungan sistem',
    description: 'Wajib diisi jika terdapat selisih kas (variance != 0)',
  })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Set true jika open bill aktif diserahterimakan ke shift berikutnya',
  })
  @IsBoolean()
  @IsOptional()
  handover_open_bills?: boolean = false;
}
