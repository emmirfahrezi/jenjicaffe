import { Module } from '@nestjs/common';
import { GeminiStockAdapter } from './gemini-stock.adapter';
import { AiAlertsService } from './ai-alerts.service';
import { AiAlertsController } from './controllers/v1/ai-alerts.controller';

@Module({
  controllers: [AiAlertsController],
  providers: [GeminiStockAdapter, AiAlertsService],
  exports: [GeminiStockAdapter, AiAlertsService],
})
export class AiAlertsModule {}
