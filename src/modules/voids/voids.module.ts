import { Module } from '@nestjs/common';
import { VoidsService } from './voids.service';
import { VoidsController } from './controllers/v1/voids.controller';
import { AuthModule } from '@modules/auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [VoidsController],
  providers: [VoidsService],
  exports: [VoidsService],
})
export class VoidsModule {}
