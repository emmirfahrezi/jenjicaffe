import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TableStatus } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';

export class CreateTableDto {
  @ApiProperty({ description: 'Zone UUID' })
  @IsUUID()
  @IsNotEmpty()
  zone_id: string;

  @ApiProperty({ example: 'NS-05' })
  @IsString()
  @IsNotEmpty()
  code: string;

  @ApiProperty({ example: 'Meja Non-Smoking 5' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional({ example: 4, default: 2 })
  @IsInt()
  @Min(1)
  @IsOptional()
  capacity?: number = 2;

  @ApiPropertyOptional({ example: 3, default: 0 })
  @IsInt()
  @IsOptional()
  pos_x?: number = 0;

  @ApiPropertyOptional({ example: 1, default: 0 })
  @IsInt()
  @IsOptional()
  pos_y?: number = 0;
}

export class UpdateTableDto {
  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  zone_id?: string;

  @ApiPropertyOptional({ example: 'NS-05' })
  @IsString()
  @IsOptional()
  code?: string;

  @ApiPropertyOptional({ example: 'Meja Non-Smoking 5' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ example: 4 })
  @IsInt()
  @Min(1)
  @IsOptional()
  capacity?: number;

  @ApiPropertyOptional()
  @IsInt()
  @IsOptional()
  pos_x?: number;

  @ApiPropertyOptional()
  @IsInt()
  @IsOptional()
  pos_y?: number;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  is_active?: boolean;
}

export class UpdateTableStatusDto {
  @ApiProperty({ enum: TableStatus, example: TableStatus.AVAILABLE })
  @IsEnum(TableStatus)
  status: TableStatus;
}
