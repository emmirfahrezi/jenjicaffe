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
import { TableStatus, ZoneType } from '@prisma/client';
import { TablesService } from '../../tables.service';
import {
  CreateTableDto,
  UpdateTableDto,
  UpdateTableStatusDto,
} from '../../core/dto/table.dto';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../../common/guards/permissions.guard';
import { Permissions } from '../../../../common/decorators/permissions.decorator';
import { GetUser } from '../../../../common/decorators/get-user.decorator';
import { PERMISSIONS } from '../../../../common/constants/permissions.constant';
import { JwtPayload } from '../../../auth/core/interfaces/jwt-payload.interface';

@ApiTags('Tables & Zones')
@ApiBearerAuth()
@Controller({ path: 'tables', version: '1' })
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class TablesController {
  constructor(private readonly tablesService: TablesService) {}

  @Get()
  @Permissions(PERMISSIONS.TABLE.VIEW)
  @ApiOperation({ summary: 'Get floor plan tables with zone, status & active order summary' })
  @ApiQuery({ name: 'zone_id', required: false })
  @ApiQuery({ name: 'zone_type', required: false, enum: ZoneType })
  @ApiQuery({ name: 'status', required: false, enum: TableStatus })
  findAll(
    @Query('zone_id') zone_id?: string,
    @Query('zone_type') zone_type?: ZoneType,
    @Query('status') status?: TableStatus,
  ) {
    return this.tablesService.findAllTables({ zone_id, zone_type, status });
  }

  @Post()
  @Permissions(PERMISSIONS.TABLE.ADD)
  @ApiOperation({ summary: 'Add a new table with auto-generated QR token' })
  create(@Body() dto: CreateTableDto, @GetUser() user: JwtPayload) {
    return this.tablesService.createTable(dto, user.userId);
  }

  @Patch(':id')
  @Permissions(PERMISSIONS.TABLE.UPDATE)
  @ApiOperation({ summary: 'Update table properties & floor coordinates' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTableDto,
    @GetUser() user: JwtPayload,
  ) {
    return this.tablesService.updateTable(id, dto, user.userId);
  }

  @Patch(':id/status')
  @Permissions(PERMISSIONS.TABLE.UPDATE_STATUS)
  @ApiOperation({ summary: 'Update table availability status (AVAILABLE / OCCUPIED / RESERVED / BILLING / CLEANING)' })
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTableStatusDto,
    @GetUser() user: JwtPayload,
  ) {
    return this.tablesService.updateTableStatus(id, dto.status, user.userId);
  }

  @Post(':id/regenerate-qr')
  @Permissions(PERMISSIONS.TABLE.UPDATE)
  @ApiOperation({ summary: 'Regenerate QR self-order token for a table' })
  regenerateQr(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser() user: JwtPayload,
  ) {
    return this.tablesService.regenerateQrToken(id, user.userId);
  }
}
