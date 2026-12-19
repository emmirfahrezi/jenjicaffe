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
import { ShiftStatus } from '@prisma/client';
import { ShiftsService } from '../../shifts.service';
import { CloseShiftDto, OpenShiftDto, PettyCashOutDto } from '../../core/dto/shift.dto';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../../common/guards/permissions.guard';
import { Permissions } from '../../../../common/decorators/permissions.decorator';
import { GetUser } from '../../../../common/decorators/get-user.decorator';
import { PERMISSIONS } from '../../../../common/constants/permissions.constant';
import { JwtPayload } from '../../../auth/core/interfaces/jwt-payload.interface';

@ApiTags('Cashier Shifts (Modal 200rb)')
@ApiBearerAuth()
@Controller({ path: 'shifts', version: '1' })
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ShiftsController {
  constructor(private readonly shiftsService: ShiftsService) {}

  @Get('current')
  @Permissions(PERMISSIONS.SHIFT.OPEN)
  @ApiOperation({ summary: 'Get active OPEN shift for current cashier' })
  getCurrent(@GetUser() user: JwtPayload) {
    return this.shiftsService.getCurrentShift(user.userId);
  }

  @Post('open')
  @Permissions(PERMISSIONS.SHIFT.OPEN)
  @ApiHeader({ name: 'x-device-id', required: false, description: 'POS PWA device identifier' })
  @ApiOperation({
    summary: 'Open a new cashier shift with opening float (default Rp 200.000, excluded from revenue)',
  })
  openShift(
    @Body() dto: OpenShiftDto,
    @GetUser() user: JwtPayload,
    @Headers('x-device-id') deviceId?: string,
  ) {
    return this.shiftsService.openShift(dto, user, deviceId);
  }

  @Post(':id/petty-cash-out')
  @Permissions(PERMISSIONS.SHIFT.PETTY_CASH)
  @ApiHeader({ name: 'x-device-id', required: false, description: 'POS PWA device identifier' })
  @ApiOperation({ summary: 'Record emergency cash-out from cashier drawer' })
  recordPettyCashOut(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PettyCashOutDto,
    @GetUser() user: JwtPayload,
    @Headers('x-device-id') deviceId?: string,
  ) {
    return this.shiftsService.recordPettyCashOut(id, dto, user, deviceId);
  }

  @Post(':id/close')
  @Permissions(PERMISSIONS.SHIFT.CLOSE)
  @ApiHeader({ name: 'x-device-id', required: false, description: 'POS PWA device identifier' })
  @ApiOperation({ summary: 'Close shift and reconcile physical cash vs expected cash' })
  closeShift(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CloseShiftDto,
    @GetUser() user: JwtPayload,
    @Headers('x-device-id') deviceId?: string,
  ) {
    return this.shiftsService.closeShift(id, dto, user, deviceId);
  }

  @Get()
  @Permissions(PERMISSIONS.SHIFT.VIEW_ALL)
  @ApiOperation({ summary: 'List all shift history & cash reconciliation variances (Owner/Management)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'status', required: false, enum: ShiftStatus })
  findAll(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('status') status?: ShiftStatus,
  ) {
    return this.shiftsService.findAllShifts({
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
      status,
    });
  }
}
