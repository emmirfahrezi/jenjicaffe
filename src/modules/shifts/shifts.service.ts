import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import {
  CashFlowCategory,
  CashFlowType,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  ShiftStatus,
  Station,
} from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '@common/prisma/prisma.service';
import { CafeUtil } from '@common/utils/cafe.util';
import { AuditService } from '@modules/audit/audit.service';
import { JwtPayload } from '@modules/auth/core/interfaces/jwt-payload.interface';
import { CloseShiftDto, OpenShiftDto, PettyCashOutDto } from './core/dto/shift.dto';

@Injectable()
export class ShiftsService {
  static readonly FALLBACK_OPENING_CASH = 200000;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private serializeShift(shift: any) {
    const openingCash = CafeUtil.toNumber(shift.opening_cash);
    const totalCashSales = CafeUtil.toNumber(shift.total_cash_sales);
    const totalNonCashSales = CafeUtil.toNumber(shift.total_non_cash_sales);
    const totalCashOut = CafeUtil.toNumber(shift.total_cash_out);
    const expectedClosingCash =
      shift.expected_closing_cash !== null && shift.expected_closing_cash !== undefined
        ? CafeUtil.toNumber(shift.expected_closing_cash)
        : openingCash + totalCashSales - totalCashOut;

    return {
      ...shift,
      opening_cash: openingCash,
      total_cash_sales: totalCashSales,
      total_non_cash_sales: totalNonCashSales,
      total_cash_out: totalCashOut,
      expected_closing_cash: expectedClosingCash,
      actual_closing_cash: CafeUtil.toNullableNumber(shift.actual_closing_cash),
      variance: CafeUtil.toNullableNumber(shift.variance),
    };
  }

  private async getDefaultOpeningCash(): Promise<number> {
    const setting = await this.prisma.systemSetting.findUnique({
      where: { key: 'DEFAULT_OPENING_CASH' },
    });
    if (setting && typeof setting.value === 'number' && setting.value >= 0) {
      return setting.value;
    }
    return ShiftsService.FALLBACK_OPENING_CASH;
  }

  async getCurrentShift(userId: number) {
    const shift = await this.prisma.cashierShift.findFirst({
      where: { cashier_id: userId, status: ShiftStatus.OPEN },
      include: {
        cashier: {
          select: { id: true, first_name: true, last_name: true, email: true },
        },
      },
    });

    if (!shift) {
      return null;
    }
    return this.serializeShift(shift);
  }

  async openShift(dto: OpenShiftDto, user: JwtPayload, deviceId?: string) {
    // 1. Idempotency check (for offline sync or retry)
    if (dto.client_shift_id) {
      const existingByClient = await this.prisma.cashierShift.findUnique({
        where: { client_shift_id: dto.client_shift_id },
      });
      if (existingByClient) {
        return this.serializeShift(existingByClient);
      }
    }

    // 2. Ensure cashier does not already have an OPEN shift
    const activeShift = await this.prisma.cashierShift.findFirst({
      where: { cashier_id: user.userId, status: ShiftStatus.OPEN },
    });
    if (activeShift) {
      throw new ConflictException(
        'SHIFT_ALREADY_OPEN: Kasir masih memiliki shift aktif yang belum ditutup',
      );
    }

    const openingCash = dto.opening_cash ?? (await this.getDefaultOpeningCash());
    const clientShiftId = dto.client_shift_id ?? crypto.randomUUID();

    const shift = await this.prisma.$transaction(async (tx) => {
      const created = await tx.cashierShift.create({
        data: {
          client_shift_id: clientShiftId,
          cashier_id: user.userId,
          device_id: deviceId ?? null,
          status: ShiftStatus.OPEN,
          opening_cash: BigInt(openingCash),
          notes: dto.notes ?? null,
        },
        include: {
          cashier: {
            select: { id: true, first_name: true, last_name: true, email: true },
          },
        },
      });

      await this.auditService.record(
        {
          actor_id: user.userId,
          action: 'SHIFT_OPEN',
          entity_type: 'CASHIER_SHIFT',
          entity_id: created.id,
          device_id: deviceId ?? null,
          after_data: {
            opening_cash: openingCash,
            notes: dto.notes ?? null,
          },
        },
        tx,
      );

      return created;
    });

    return this.serializeShift(shift);
  }

  async recordPettyCashOut(
    shiftId: string,
    dto: PettyCashOutDto,
    user: JwtPayload,
    deviceId?: string,
  ) {
    const shift = await this.prisma.cashierShift.findUnique({ where: { id: shiftId } });
    if (!shift) {
      throw new NotFoundException(`Shift ${shiftId} not found`);
    }
    if (shift.status !== ShiftStatus.OPEN) {
      throw new BadRequestException('Cannot record petty cash on a closed shift');
    }
    if (shift.cashier_id !== user.userId && user.station !== Station.ALL) {
      throw new ForbiddenException('You can only record petty cash on your own active shift');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const nextShift = await tx.cashierShift.update({
        where: { id: shiftId },
        data: {
          total_cash_out: { increment: BigInt(dto.amount) },
        },
      });

      const cashFlow = await tx.cashFlowEntry.create({
        data: {
          entry_date: CafeUtil.getWibDateOnly(),
          type: CashFlowType.CASH_OUT,
          category: CashFlowCategory.PETTY_CASH_EXPENSE,
          amount: BigInt(dto.amount),
          payment_method: PaymentMethod.CASH,
          reference_type: 'SHIFT_PETTY_CASH',
          reference_id: shiftId,
          shift_id: shiftId,
          description: dto.description,
          created_by_id: user.userId,
        },
      });

      await this.auditService.record(
        {
          actor_id: user.userId,
          action: 'SHIFT_PETTY_CASH_OUT',
          entity_type: 'CASHIER_SHIFT',
          entity_id: shiftId,
          device_id: deviceId ?? null,
          after_data: {
            amount: dto.amount,
            description: dto.description,
            cash_flow_id: cashFlow.id,
          },
        },
        tx,
      );

      return nextShift;
    });

    return this.serializeShift(updated);
  }

  async closeShift(
    shiftId: string,
    dto: CloseShiftDto,
    user: JwtPayload,
    deviceId?: string,
  ) {
    const shift = await this.prisma.cashierShift.findUnique({ where: { id: shiftId } });
    if (!shift) {
      throw new NotFoundException(`Shift ${shiftId} not found`);
    }
    if (shift.status !== ShiftStatus.OPEN) {
      throw new BadRequestException('Shift is already closed');
    }
    if (shift.cashier_id !== user.userId && user.station !== Station.ALL) {
      throw new ForbiddenException('You can only close your own active shift');
    }

    // Check remaining OPEN bills tied to this shift
    if (!dto.handover_open_bills) {
      const openOrderCount = await this.prisma.order.count({
        where: { shift_id: shiftId, status: OrderStatus.OPEN },
      });
      if (openOrderCount > 0) {
        throw new BadRequestException(
          `OPEN_BILLS_EXIST: Masih ada ${openOrderCount} Open Bill yang belum dibayar. Selesaikan atau aktifkan handover_open_bills.`,
        );
      }
    }

    // Recompute authoritative cash & non-cash sales from settled payments in this shift
    const settledPayments = await this.prisma.payment.findMany({
      where: { shift_id: shiftId, status: PaymentStatus.PAID },
      select: { method: true, amount: true },
    });

    let computedCashSales = 0n;
    let computedNonCashSales = 0n;
    for (const p of settledPayments) {
      if (p.method === PaymentMethod.CASH) {
        computedCashSales += p.amount;
      } else {
        computedNonCashSales += p.amount;
      }
    }

    // Use max of ledger-computed sales and cached counter (supports pre-populated/offline counters cleanly)
    const totalCashSales =
      computedCashSales > 0n ? computedCashSales : shift.total_cash_sales;
    const totalNonCashSales =
      computedNonCashSales > 0n ? computedNonCashSales : shift.total_non_cash_sales;

    // Formula: Expected Cash = Opening Float (Rp 200.000) + Cash Sales - Petty Cash Out
    const expectedClosingCash =
      shift.opening_cash + totalCashSales - shift.total_cash_out;
    const actualClosingCash = BigInt(dto.actual_closing_cash);
    const variance = actualClosingCash - expectedClosingCash;

    if (variance !== 0n && !dto.notes?.trim()) {
      throw new BadRequestException(
        'VARIANCE_NOTE_REQUIRED: Alasan selisih kas wajib diisi saat kas aktual berbeda dengan kas sistem',
      );
    }

    const closedShift = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.cashierShift.update({
        where: { id: shiftId },
        data: {
          status: ShiftStatus.CLOSED,
          total_cash_sales: totalCashSales,
          total_non_cash_sales: totalNonCashSales,
          expected_closing_cash: expectedClosingCash,
          actual_closing_cash: actualClosingCash,
          variance,
          notes: dto.notes ?? shift.notes,
          closed_at: new Date(),
        },
        include: {
          cashier: {
            select: { id: true, first_name: true, last_name: true, email: true },
          },
        },
      });

      await this.auditService.record(
        {
          actor_id: user.userId,
          action: 'SHIFT_CLOSE',
          entity_type: 'CASHIER_SHIFT',
          entity_id: shiftId,
          device_id: deviceId ?? null,
          after_data: {
            opening_cash: CafeUtil.toNumber(shift.opening_cash),
            total_cash_sales: CafeUtil.toNumber(totalCashSales),
            total_non_cash_sales: CafeUtil.toNumber(totalNonCashSales),
            total_cash_out: CafeUtil.toNumber(shift.total_cash_out),
            expected_closing_cash: CafeUtil.toNumber(expectedClosingCash),
            actual_closing_cash: dto.actual_closing_cash,
            variance: CafeUtil.toNumber(variance),
            notes: dto.notes ?? null,
          },
        },
        tx,
      );

      return updated;
    });

    return this.serializeShift(closedShift);
  }

  async findAllShifts(query: { page?: number; limit?: number; status?: ShiftStatus }) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where = query.status ? { status: query.status } : {};

    const [shifts, total] = await Promise.all([
      this.prisma.cashierShift.findMany({
        where,
        skip,
        take: limit,
        orderBy: { opened_at: 'desc' },
        include: {
          cashier: {
            select: { id: true, first_name: true, last_name: true, email: true },
          },
        },
      }),
      this.prisma.cashierShift.count({ where }),
    ]);

    return {
      data: shifts.map((s) => this.serializeShift(s)),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}
