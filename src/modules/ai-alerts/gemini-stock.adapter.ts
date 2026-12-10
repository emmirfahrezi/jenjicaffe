import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AlertSource, AlertUrgency, InventoryItemType, Station } from '@prisma/client';

export interface StockAnalysisInput {
  itemType: InventoryItemType;
  itemName: string;
  station: Station;
  unit: string;
  currentStock: number;
  minThreshold: number;
  avgDailyUsage: number;
  remainingMonthlyBudgetIdr: number;
  lastUnitCostIdr?: number;
}

export interface StockAnalysisOutput {
  urgency: AlertUrgency;
  estimated_days_left: number;
  recommended_restock_qty: number;
  ai_summary: string;
  source: AlertSource;
}

@Injectable()
export class GeminiStockAdapter {
  private readonly logger = new Logger(GeminiStockAdapter.name);

  constructor(private readonly configService: ConfigService) {}

  private get apiKey(): string {
    return this.configService.get<string>('GEMINI_API_KEY') || '';
  }

  /**
   * Deterministic rule-based fallback so stock warnings NEVER fail if Gemini API is unset/down/timeout.
   */
  computeRuleBasedFallback(input: StockAnalysisInput): StockAnalysisOutput {
    const safeAvgUsage = Math.max(input.avgDailyUsage, 0.5);
    const estimatedDaysLeft =
      input.currentStock <= 0
        ? 0
        : Number((input.currentStock / safeAvgUsage).toFixed(2));

    const targetStockFor7Days = Math.ceil(safeAvgUsage * 7);
    const minTarget = Math.max(Math.ceil(input.minThreshold * 2), 1);
    const recommendedQty = Math.max(targetStockFor7Days - input.currentStock, minTarget, 1);

    let urgency: AlertUrgency = AlertUrgency.LOW;
    if (input.currentStock <= 0 || estimatedDaysLeft <= 1) {
      urgency = AlertUrgency.HIGH;
    } else if (estimatedDaysLeft <= 3 || input.currentStock <= input.minThreshold) {
      urgency = AlertUrgency.MEDIUM;
    }

    const summary =
      input.currentStock <= 0
        ? `Stok ${input.itemName} (${input.station}) sudah HABIS (0 ${input.unit}). Segera restock minimal ${recommendedQty} ${input.unit}.`
        : `Stok ${input.itemName} (${input.station}) tersisa ${input.currentStock} ${input.unit} (batas min ${input.minThreshold}). Dengan rata-rata pemakaian ${safeAvgUsage.toFixed(1)} ${input.unit}/hari, diperkirakan habis dalam ${estimatedDaysLeft} hari. Rekomendasi restock: ${recommendedQty} ${input.unit}.`;

    return {
      urgency,
      estimated_days_left: estimatedDaysLeft,
      recommended_restock_qty: recommendedQty,
      ai_summary: summary,
      source: AlertSource.RULE_BASED_FALLBACK,
    };
  }

  async analyzeStock(input: StockAnalysisInput): Promise<StockAnalysisOutput> {
    if (!this.apiKey) {
      return this.computeRuleBasedFallback(input);
    }

    const prompt = [
      'Anda adalah asisten manajemen inventaris cafe di Indonesia.',
      'Analisis kondisi stok berikut dan kembalikan HANYA JSON valid dengan schema:',
      '{ "urgency": "HIGH" | "MEDIUM" | "LOW", "estimated_days_left": number, "recommended_restock_qty": number, "ai_summary": string }',
      'Gunakan bahasa Indonesia yang singkat, jelas, dan operasional untuk Head Kitchen / Head Bar / Owner.',
      `Data: ${JSON.stringify(input)}`,
    ].join('\n');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(this.apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.2,
          },
        }),
      });

      if (!res.ok) {
        this.logger.warn(`Gemini API returned HTTP ${res.status}; falling back to rule-based alert`);
        return this.computeRuleBasedFallback(input);
      }

      const payload: any = await res.json();
      const text: string | undefined = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) {
        return this.computeRuleBasedFallback(input);
      }

      const parsed = JSON.parse(text);
      const validUrgencies: AlertUrgency[] = [
        AlertUrgency.HIGH,
        AlertUrgency.MEDIUM,
        AlertUrgency.LOW,
      ];
      const urgency = validUrgencies.includes(parsed.urgency)
        ? (parsed.urgency as AlertUrgency)
        : AlertUrgency.MEDIUM;

      const estimatedDays = Number(parsed.estimated_days_left);
      const recommendedQty = Number(parsed.recommended_restock_qty);

      if (!Number.isFinite(estimatedDays) || !Number.isFinite(recommendedQty) || !parsed.ai_summary) {
        return this.computeRuleBasedFallback(input);
      }

      return {
        urgency,
        estimated_days_left: Math.max(0, Number(estimatedDays.toFixed(2))),
        recommended_restock_qty: Math.max(1, Number(recommendedQty.toFixed(2))),
        ai_summary: String(parsed.ai_summary).slice(0, 1000),
        source: AlertSource.GEMINI_AI,
      };
    } catch (err: any) {
      this.logger.warn(`Gemini API call failed (${err?.message}); using rule-based fallback`);
      return this.computeRuleBasedFallback(input);
    } finally {
      clearTimeout(timer);
    }
  }
}
