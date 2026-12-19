import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { VoidStockAction } from '@prisma/client';
import { VoidsService } from '../../voids.service';
import { ExecuteVoidDto } from '../../core/dto/void.dto';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../../common/guards/permissions.guard';
import { Permissions } from '../../../../common/decorators/permissions.decorator';
import { GetUser } from '../../../../common/decorators/get-user.decorator';
import { PERMISSIONS } from '../../../../common/constants/permissions.constant';
import { JwtPayload } from '../../../auth/core/interfaces/jwt-payload.interface';

@ApiTags('Void Authorization (PIN) & Void Stock')
@ApiBearerAuth()
@Controller({ version: '1' })
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class VoidsController {
  constructor(private readonly voidsService: VoidsService) {}

  @Post('orders/:id/void')
  @Permissions(PERMISSIONS.VOID.REQUEST)
  @ApiHeader({ name: 'x-device-id', required: false, description: 'POS PWA device identifier' })
  @ApiOperation({
    summary: 'Execute PIN-authorized void (ITEM or FULL_ORDER) with Void Stock (RETURN_STOCK vs WASTE)',
  })
  executeVoid(
    @Param('id', ParseUUIDPipe) orderId: string,
    @Body() dto: ExecuteVoidDto,
    @GetUser() user: JwtPayload,
    @Headers('x-device-id') deviceId?: string,
  ) {
    return this.voidsService.executeVoid(orderId, dto, user, deviceId);
  }

  @Get('voids')
  @Permissions(PERMISSIONS.VOID.VIEW)
  @ApiOperation({ summary: 'List void & waste history (station-scoped for Head Kitchen / Head Bar)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'stock_action', required: false, enum: VoidStockAction })
  findAll(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('stock_action') stock_action?: VoidStockAction,
    @GetUser() user?: JwtPayload,
  ) {
    return this.voidsService.findAllVoids(
      {
        page: page ? Number(page) : 1,
        limit: limit ? Number(limit) : 20,
        stock_action,
      },
      user!,
    );
  }
}
