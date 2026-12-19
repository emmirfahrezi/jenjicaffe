import { Module } from '@nestjs/common';
import { SyncService } from './sync.service';
import { SyncController } from './controllers/v1/sync.controller';
import { AuthModule } from '../auth/auth.module';
import { MenusModule } from '../menus/menus.module';
import { TablesModule } from '../tables/tables.module';

@Module({
  imports: [AuthModule, MenusModule, TablesModule],
  controllers: [SyncController],
  providers: [SyncService],
  exports: [SyncService],
})
export class SyncModule {}
