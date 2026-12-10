import { Module } from '@nestjs/common';
import { InventoryService } from './inventory.service';
import { InventoryController } from './controllers/v1/inventory.controller';
import { AiAlertsModule } from '@modules/ai-alerts/ai-alerts.module';

@Module({
  imports: [AiAlertsModule],
  controllers: [InventoryController],
  providers: [InventoryService],
  exports: [InventoryService],
})
export class InventoryModule {}
