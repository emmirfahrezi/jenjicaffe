/**
 * Utility helpers for Asia/Jakarta (WIB, UTC+7) business date calculations
 * and safe BigInt -> number serialization for IDR currency values.
 */
export class CafeUtil {
  static readonly WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

  /**
   * Returns current YYYY-MM string in Asia/Jakarta (WIB) for monthly purchasing budget tracking.
   */
  static getWibBudgetMonth(date: Date = new Date()): string {
    const wib = new Date(date.getTime() + this.WIB_OFFSET_MS);
    const year = wib.getUTCFullYear();
    const month = String(wib.getUTCMonth() + 1).padStart(2, '0');
    return `${year}-${month}`;
  }

  /**
   * Returns a Date representing YYYY-MM-DD 00:00:00Z matching the calendar day in WIB (for PostgreSQL @db.Date).
   */
  static getWibDateOnly(date: Date = new Date()): Date {
    const wib = new Date(date.getTime() + this.WIB_OFFSET_MS);
    const year = wib.getUTCFullYear();
    const month = wib.getUTCMonth();
    const day = wib.getUTCDate();
    return new Date(Date.UTC(year, month, day));
  }

  /**
   * Converts Prisma BigInt IDR amounts to safe JS integer number (safe up to Rp 9 quadrillion).
   */
  static toNumber(value: bigint | number | null | undefined): number {
    if (value === null || value === undefined) {
      return 0;
    }
    return typeof value === 'bigint' ? Number(value) : value;
  }

  static toNullableNumber(value: bigint | number | null | undefined): number | null {
    if (value === null || value === undefined) {
      return null;
    }
    return typeof value === 'bigint' ? Number(value) : value;
  }
}
