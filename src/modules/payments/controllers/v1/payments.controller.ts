import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../../../common/decorators/public.decorator';
import { PaymentsService } from '../../payments.service';
import { MidtransWebhookDto } from '../../core/dto/midtrans-webhook.dto';

@ApiTags('Payments & Webhooks')
@Controller({ path: 'webhooks', version: '1' })
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Public()
  @Post('midtrans')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Midtrans Core API QRIS webhook callback (SHA-512 signature verified & idempotent)',
  })
  handleMidtransWebhook(@Body() dto: MidtransWebhookDto) {
    return this.paymentsService.handleMidtransWebhook(dto);
  }
}
