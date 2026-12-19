import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export enum UploadFolder {
  MENUS = 'menus',
  RECEIPTS = 'receipts',
  GENERAL = 'general',
}

export class UploadImageBodyDto {
  @ApiPropertyOptional({
    enum: UploadFolder,
    default: UploadFolder.GENERAL,
    description: 'Target Cloudinary subfolder under jenjicafe/',
  })
  @IsEnum(UploadFolder)
  @IsOptional()
  folder?: UploadFolder = UploadFolder.GENERAL;
}

export class UploadImageResponseDto {
  @ApiProperty({ example: 'https://res.cloudinary.com/oiadla1z/image/upload/v1/jenjicafe/menus/abc.webp' })
  url: string;

  @ApiProperty({ example: 'jenjicafe/menus/abc' })
  public_id: string;

  @ApiProperty({ example: 'webp' })
  format: string;

  @ApiProperty({ example: 1024 })
  width: number;

  @ApiProperty({ example: 768 })
  height: number;

  @ApiProperty({ example: 84512 })
  bytes: number;

  @ApiProperty({ example: 'jenjicafe/menus' })
  folder: string;
}

export class DeleteImageDto {
  @ApiProperty({
    example: 'jenjicafe/menus/abc123',
    description: 'Cloudinary public_id returned when uploading the image',
  })
  @IsString()
  @IsNotEmpty()
  public_id: string;
}
