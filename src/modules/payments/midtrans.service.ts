import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

export interface MidtransQrisChargeResult {
  midtrans_order_id: string;
  midtrans_transaction_id: string | null;
  qris_url: string;
  qris_string: string;
  expired_at: Date;
  raw_response: Record<string, any>;
}

@Injectable()
export class MidtransService {
  private readonly logger = new Logger(MidtransService.name);

  constructor(private readonly configService: ConfigService) {}

  private get serverKey(): string {
    return this.configService.get<string>('MIDTRANS_SERVER_KEY') || '';
  }

  private get isProduction(): boolean {
    const val = this.configService.get<string | boolean>('MIDTRANS_IS_PRODUCTION');
    return val === true || val === 'true';
  }

  private get baseUrl(): string {
    return this.isProduction
      ? 'https://api.midtrans.com'
      : 'https://api.sandbox.midtrans.com';
  }

  /**
   * Charges a Dynamic QRIS transaction via Midtrans Core API v2.
   * Falls back to a deterministic sandbox mock in non-production when MIDTRANS_SERVER_KEY is unset.
   */
  async chargeDynamicQris(params: {
    midtransOrderId: string;
    grossAmount: number;
    customerName?: string | null;
    expiryMinutes?: number;
  }): Promise<MidtransQrisChargeResult> {
    const expiryMinutes = params.expiryMinutes ?? 15;
    const expiredAt = new Date(Date.now() + expiryMinutes * 60 * 1000);

    if (!this.serverKey) {
      if (this.configService.get<string>('NODE_ENV') === 'production') {
        throw new Error('MIDTRANS_SERVER_KEY is required in production');
      }
      this.logger.warn(
        `MIDTRANS_SERVER_KEY not set — returning local sandbox mock QRIS for ${params.midtransOrderId}`,
      );
      const mockQrString = `00020101021226580014ID.CO.JENJICAFE.WWW0215${params.midtransOrderId}5406${params.grossAmount}5802ID5910JENJI CAFE6304MOCK`;
      return {
        midtrans_order_id: params.midtransOrderId,
        midtrans_transaction_id: `mock-tx-${params.midtransOrderId}`,
        qris_url: `https://api.sandbox.midtrans.com/v2/qris/${params.midtransOrderId}/qr-code`,
        qris_string: mockQrString,
        expired_at: expiredAt,
        raw_response: { mock: true, gross_amount: params.grossAmount },
      };
    }

    const authHeader = Buffer.from(`${this.serverKey}:`).toString('base64');
    const body = {
      payment_type: 'qris',
      transaction_details: {
        order_id: params.midtransOrderId,
        gross_amount: params.grossAmount,
      },
      qris: {
        acquirer: 'gopay',
      },
      custom_expiry: {
        expiry_duration: expiryMinutes,
        unit: 'minute',
      },
      ...(params.customerName
        ? { customer_details: { first_name: params.customerName } }
        : {}),
    };

    const res = await fetch(`${this.baseUrl}/v2/charge`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Basic ${authHeader}`,
      },
      body: JSON.stringify(body),
    });

    const data: any = await res.json();
    if (!res.ok || (data.status_code && !['200', '201'].includes(String(data.status_code)))) {
      this.logger.error(`Midtrans charge failed: ${JSON.stringify(data)}`);
      throw new Error(data.status_message || 'Midtrans QRIS charge failed');
    }

    const qrAction = Array.isArray(data.actions)
      ? data.actions.find((a: any) => a.name === 'generate-qr-code')
      : null;

    return {
      midtrans_order_id: data.order_id ?? params.midtransOrderId,
      midtrans_transaction_id: data.transaction_id ?? null,
      qris_url: qrAction?.url ?? '',
      qris_string: data.qr_string ?? '',
      expired_at: data.expiry_time ? new Date(data.expiry_time) : expiredAt,
      raw_response: data,
    };
  }

  /**
   * Verifies Midtrans webhook SHA-512 signature:
   * SHA512(order_id + status_code + gross_amount + server_key)
   */
  verifyWebhookSignature(params: {
    order_id: string;
    status_code: string;
    gross_amount: string;
    signature_key: string;
  }): boolean {
    if (!this.serverKey || !params.signature_key) {
      return false;
    }
    const raw = `${params.order_id}${params.status_code}${params.gross_amount}${this.serverKey}`;
    const expected = crypto.createHash('sha512').update(raw).digest('hex');

    const expectedBuf = Buffer.from(expected, 'utf8');
    const actualBuf = Buffer.from(params.signature_key, 'utf8');
    if (expectedBuf.length !== actualBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(expectedBuf, actualBuf);
  }
}
