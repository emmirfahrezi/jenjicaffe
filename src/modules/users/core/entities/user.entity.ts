import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { User as PrismaUser, Position, Station } from '@prisma/client';
import { Exclude } from 'class-transformer';

export class UserEntity implements Partial<PrismaUser> {
  @ApiProperty()
  id: number;

  @ApiProperty()
  email: string;

  @Exclude()
  password: string;

  @Exclude()
  pin_hash: string | null;

  @Exclude()
  pin_salt: string | null;

  @Exclude()
  offline_pin_verifier: string | null;

  @ApiProperty()
  first_name: string;

  @ApiProperty()
  last_name: string;

  @ApiProperty({ enum: Station })
  station: Station;

  @ApiProperty()
  has_pin: boolean;

  @ApiPropertyOptional()
  pin_updated_at: Date | null;

  @ApiProperty()
  is_active: boolean;

  @ApiProperty()
  position_id: number;

  @ApiPropertyOptional()
  position?: Partial<Position>;

  @ApiPropertyOptional()
  permissions?: string[];

  @ApiProperty()
  created_at: Date;

  @ApiProperty()
  updated_at: Date;

  @ApiPropertyOptional()
  deleted_at: Date | null;

  constructor(partial: Partial<UserEntity>) {
    Object.assign(this, partial);
  }
}
