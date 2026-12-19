import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { OrderStatus, SyncStatus } from '@prisma/client';
import { OrdersService } from '../../orders.service';
import {
  AddOrderItemsDto,
  CreatePosOrderDto,
  MoveTableDto,
  PayOrderDto,
} from '../../core/dto/order.dto';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../../common/guards/permissions.guard';
import { Permissions } from '../../../../common/decorators/permissions.decorator';
import { GetUser } from '../../../../common/decorators/get-user.decorator';
import { PERMISSIONS } from '../../../../common/constants/permissions.constant';
import { JwtPayload } from '../../../auth/core/interfaces/jwt-payload.interface';

@ApiTags('POS Orders & Open Bill')
@ApiBearerAuth()
@Controller({ path: 'orders', version: '1' })
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  @Permissions(PERMISSIONS.ORDER.CREATE)
  @ApiHeader({ name: 'x-device-id', required: false, description: 'POS PWA device identifier' })
  @ApiOperation({ summary: 'Create POS Order (supports PAY_FIRST & OPEN_BILL)' })
  create(
    @Body() dto: CreatePosOrderDto,
    @GetUser() user: JwtPayload,
    @Headers('x-device-id') deviceId?: string,
  ) {
    return this.ordersService.createPosOrder(dto, user, deviceId);
  }

  @Get()
  @Permissions(PERMISSIONS.ORDER.VIEW)
  @ApiOperation({ summary: 'List & filter transactions' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'status', required: false, enum: OrderStatus })
  @ApiQuery({ name: 'sync_status', required: false, enum: SyncStatus })
  @ApiQuery({ name: 'shift_id', required: false })
  @ApiQuery({ name: 'table_id', required: false })
  @ApiQuery({ name: 'search', required: false })
  findAll(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('status') status?: OrderStatus,
    @Query('sync_status') sync_status?: SyncStatus,
    @Query('shift_id') shift_id?: string,
    @Query('table_id') table_id?: string,
    @Query('search') search?: string,
  ) {
    return this.ordersService.findAllOrders({
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
      status,
      sync_status,
      shift_id,
      table_id,
      search,
    });
  }

  @Get(':id')
  @Permissions(PERMISSIONS.ORDER.VIEW)
  @ApiOperation({ summary: 'Get transaction detail including items, payments & void history' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.ordersService.findOneOrder(id);
  }

  @Post(':id/items')
  @Permissions(PERMISSIONS.ORDER.UPDATE)
  @ApiOperation({ summary: 'Add next batch of items to an active OPEN_BILL order' })
  addItems(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddOrderItemsDto,
    @GetUser() user: JwtPayload,
  ) {
    return this.ordersService.addItemsToOpenBill(id, dto, user);
  }

  @Patch(':id/move-table')
  @Permissions(PERMISSIONS.ORDER.UPDATE)
  @ApiOperation({ summary: 'Move an OPEN_BILL order to another available table' })
  moveTable(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MoveTableDto,
    @GetUser() user: JwtPayload,
  ) {
    return this.ordersService.moveTable(id, dto.target_table_id, user);
  }

  @Post(':id/pay')
  @Permissions(PERMISSIONS.ORDER.PAY)
  @ApiHeader({ name: 'x-device-id', required: false, description: 'POS PWA device identifier' })
  @ApiOperation({ summary: 'Settle an OPEN_BILL order (Cash / Midtrans QRIS Dinamis / Transfer / EDC)' })
  pay(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PayOrderDto,
    @GetUser() user: JwtPayload,
    @Headers('x-device-id') deviceId?: string,
  ) {
    return this.ordersService.payOpenBill(id, dto, user, deviceId);
  }
}
