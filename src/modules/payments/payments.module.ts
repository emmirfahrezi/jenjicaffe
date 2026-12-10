import { Module } from '@nestjs/common';
import { MidtransService } from './midtrans.service';
import { PaymentsService } from './payments.service';
import { PaymentsController } from './controllers/v1/payments.controller';

@Module({
  controllers: [PaymentsController],
  providers: [MidtransService, PaymentsService],
  exports: [MidtransService, PaymentsService],
})
export class PaymentsModule {}
