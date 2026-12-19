import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

export interface RecordAuditParams {
  actor_id?: number | null;
  approver_id?: number | null;
  action: string;
  entity_type: string;
  entity_id: string;
  before_data?: Record<string, any> | null;
  after_data?: Record<string, any> | null;
  ip_address?: string | null;
  device_id?: string | null;
  is_offline_event?: boolean;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Appends an immutable audit trail entry. Accepts an optional Prisma transaction client
   * so the audit record commits atomically with the business transaction.
   */
  async record(
    params: RecordAuditParams,
    tx?: Prisma.TransactionClient,
  ) {
    const client = tx ?? this.prisma;
    return client.auditLog.create({
      data: {
        actor_id: params.actor_id ?? null,
        approver_id: params.approver_id ?? null,
        action: params.action,
        entity_type: params.entity_type,
        entity_id: params.entity_id,
        before_data: params.before_data ?? Prisma.JsonNull,
        after_data: params.after_data ?? Prisma.JsonNull,
        ip_address: params.ip_address ?? null,
        device_id: params.device_id ?? null,
        is_offline_event: params.is_offline_event ?? false,
      },
    });
  }

  async findAll(query: {
    page?: number;
    limit?: number;
    action?: string;
    entity_type?: string;
    actor_id?: number;
    is_offline_event?: boolean;
  }) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.AuditLogWhereInput = {};
    if (query.action) where.action = query.action;
    if (query.entity_type) where.entity_type = query.entity_type;
    if (query.actor_id) where.actor_id = query.actor_id;
    if (query.is_offline_event !== undefined) where.is_offline_event = query.is_offline_event;

    const [data, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: 'desc' },
        include: {
          actor: {
            select: { id: true, first_name: true, last_name: true, email: true, station: true },
          },
          approver: {
            select: { id: true, first_name: true, last_name: true, email: true, station: true },
          },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}
