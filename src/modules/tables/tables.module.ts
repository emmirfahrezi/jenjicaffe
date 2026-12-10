import { Module } from '@nestjs/common';
import { TablesService } from './tables.service';
import { ZonesController } from './controllers/v1/zones.controller';
import { TablesController } from './controllers/v1/tables.controller';

@Module({
  controllers: [ZonesController, TablesController],
  providers: [TablesService],
  exports: [TablesService],
})
export class TablesModule {}
