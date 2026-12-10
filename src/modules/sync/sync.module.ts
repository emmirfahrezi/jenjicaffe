import { Module } from '@nestjs/common';
import { SyncService } from './sync.service';
import { SyncController } from './controllers/v1/sync.controller';
import { AuthModule } from '@modules/auth/auth.module';
import { MenusModule } from '@modules/menus/menus.module';
import { TablesModule } from '@modules/tables/tables.module';

@Module({
  imports: [AuthModule, MenusModule, TablesModule],
  controllers: [SyncController],
  providers: [SyncService],
  exports: [SyncService],
})
export class SyncModule {}
