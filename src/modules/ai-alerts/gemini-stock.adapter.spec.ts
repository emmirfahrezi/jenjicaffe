import { ConfigService } from '@nestjs/config';
import { AlertSource, AlertUrgency, InventoryItemType, Station } from '@prisma/client';
import { GeminiStockAdapter } from './gemini-stock.adapter';

describe('GeminiStockAdapter (AI Stock Warning & Rule-Based Fallback)', () => {
  it('falls back cleanly to rule-based HIGH urgency prediction when GEMINI_API_KEY is unset', async () => {
    const config = {
      get: jest.fn().mockReturnValue(''),
    } as unknown as ConfigService;

    const adapter = new GeminiStockAdapter(config);
    const res = await adapter.analyzeStock({
      itemType: InventoryItemType.MENU_ITEM,
      itemName: 'Butter Croissant',
      station: Station.KITCHEN,
      unit: 'porsi',
      currentStock: 2,
      minThreshold: 3,
      avgDailyUsage: 5,
      remainingMonthlyBudgetIdr: 2500000,
    });

    expect(res.source).toBe(AlertSource.RULE_BASED_FALLBACK);
    expect(res.urgency).toBe(AlertUrgency.HIGH); // 2 / 5 = 0.4 days left (<= 1 day)
    expect(res.estimated_days_left).toBe(0.4);
    expect(res.recommended_restock_qty).toBeGreaterThanOrEqual(33);
    expect(res.ai_summary).toContain('Butter Croissant');
  });

  it('flags zero stock immediately as HIGH urgency with 0 days left', () => {
    const config = { get: jest.fn().mockReturnValue('') } as unknown as ConfigService;
    const adapter = new GeminiStockAdapter(config);

    const res = adapter.computeRuleBasedFallback({
      itemType: InventoryItemType.RAW_MATERIAL,
      itemName: 'Susu Fresh Milk 1L',
      station: Station.BAR,
      unit: 'liter',
      currentStock: 0,
      minThreshold: 4,
      avgDailyUsage: 3,
      remainingMonthlyBudgetIdr: 1000000,
    });

    expect(res.urgency).toBe(AlertUrgency.HIGH);
    expect(res.estimated_days_left).toBe(0);
    expect(res.ai_summary).toContain('HABIS');
  });
});
