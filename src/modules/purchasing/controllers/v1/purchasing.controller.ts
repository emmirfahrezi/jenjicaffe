import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { PurchaseOrderStatus } from '@prisma/client';
import { PurchasingService } from '../../purchasing.service';
import {
  ApprovePurchaseOrderDto,
  CreatePurchaseOrderDto,
  ReceivePurchaseOrderDto,
} from '../../core/dto/purchasing.dto';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../../common/guards/permissions.guard';
import { Permissions } from '../../../../common/decorators/permissions.decorator';
import { GetUser } from '../../../../common/decorators/get-user.decorator';
import { PERMISSIONS } from '../../../../common/constants/permissions.constant';
import { JwtPayload } from '../../../auth/core/interfaces/jwt-payload.interface';

@ApiTags('Purchasing (Budget 5 Juta/Bulan)')
@ApiBearerAuth()
@Controller({ path: 'purchasing', version: '1' })
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class PurchasingController {
  constructor(private readonly purchasingService: PurchasingService) {}

  @Get('budget-summary')
  @Permissions(PERMISSIONS.PURCHASING.VIEW)
  @ApiOperation({ summary: 'Get monthly purchasing budget status against Rp 5.000.000 limit' })
  @ApiQuery({ name: 'budget_month', required: false, example: '2026-12' })
  getBudgetSummary(@Query('budget_month') budget_month?: string) {
    return this.purchasingService.getBudgetSummary(budget_month);
  }

  @Get()
  @Permissions(PERMISSIONS.PURCHASING.VIEW)
  @ApiOperation({ summary: 'List Purchase Orders (station-scoped for Head Kitchen / Head Bar)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'budget_month', required: false, example: '2026-12' })
  @ApiQuery({ name: 'status', required: false, enum: PurchaseOrderStatus })
  findAll(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('budget_month') budget_month?: string,
    @Query('status') status?: PurchaseOrderStatus,
    @GetUser() user?: JwtPayload,
  ) {
    return this.purchasingService.findAll(
      {
        page: page ? Number(page) : 1,
        limit: limit ? Number(limit) : 20,
        budget_month,
        status,
      },
      user!,
    );
  }

  @Post()
  @Permissions(PERMISSIONS.PURCHASING.CREATE)
  @ApiOperation({
    summary: 'Create Purchase Order (auto PENDING_OWNER_APPROVAL when exceeding Rp 5M monthly budget)',
  })
  create(@Body() dto: CreatePurchaseOrderDto, @GetUser() user: JwtPayload) {
    return this.purchasingService.createPurchaseOrder(dto, user);
  }

  @Patch(':id/approve')
  @Permissions(PERMISSIONS.PURCHASING.APPROVE_OVER_BUDGET)
  @ApiOperation({ summary: 'Approve or Reject an over-budget Purchase Order (Owner / Management only)' })
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApprovePurchaseOrderDto,
    @GetUser() user: JwtPayload,
  ) {
    return this.purchasingService.approveOverBudgetPo(id, dto, user);
  }

  @Patch(':id/receive')
  @Permissions(PERMISSIONS.PURCHASING.RECEIVE)
  @ApiOperation({ summary: 'Confirm goods received -> auto Stock In, Resolve AI Alert & CashFlow Out' })
  receive(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReceivePurchaseOrderDto,
    @GetUser() user: JwtPayload,
  ) {
    return this.purchasingService.receivePurchaseOrder(id, dto, user);
  }
}
