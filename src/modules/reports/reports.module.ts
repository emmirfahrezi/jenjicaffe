import { Module } from '@nestjs/common';
import { ReportsService } from './reports.service';
import { ReportsController } from './controllers/v1/reports.controller';
import { PurchasingModule } from '@modules/purchasing/purchasing.module';

@Module({
  imports: [PurchasingModule],
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
