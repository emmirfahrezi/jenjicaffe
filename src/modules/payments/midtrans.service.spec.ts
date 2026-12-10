import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { MidtransService } from './midtrans.service';

describe('MidtransService (QRIS Dinamis & SHA-512 Signature)', () => {
  it('verifies valid SHA-512 webhook signature and rejects tampered payload', () => {
    const serverKey = 'SB-Mid-server-TESTKEY123';
    const config = {
      get: jest.fn((key: string) => (key === 'MIDTRANS_SERVER_KEY' ? serverKey : 'development')),
    } as unknown as ConfigService;

    const service = new MidtransService(config);
    const validSig = crypto
      .createHash('sha512')
      .update(`INV-20261211-00120056000.00${serverKey}`)
      .digest('hex');

    expect(
      service.verifyWebhookSignature({
        order_id: 'INV-20261211-001',
        status_code: '200',
        gross_amount: '56000.00',
        signature_key: validSig,
      }),
    ).toBe(true);

    // Tampered gross_amount must fail
    expect(
      service.verifyWebhookSignature({
        order_id: 'INV-20261211-001',
        status_code: '200',
        gross_amount: '1000.00',
        signature_key: validSig,
      }),
    ).toBe(false);
  });

  it('returns deterministic local mock QRIS in non-production when MIDTRANS_SERVER_KEY is unset', async () => {
    const config = {
      get: jest.fn((key: string) => (key === 'NODE_ENV' ? 'development' : '')),
    } as unknown as ConfigService;

    const service = new MidtransService(config);
    const result = await service.chargeDynamicQris({
      midtransOrderId: 'INV-TEST-001',
      grossAmount: 50000,
    });

    expect(result.midtrans_order_id).toBe('INV-TEST-001');
    expect(result.qris_string).toContain('INV-TEST-001');
    expect(result.expired_at.getTime()).toBeGreaterThan(Date.now());
  });
});
