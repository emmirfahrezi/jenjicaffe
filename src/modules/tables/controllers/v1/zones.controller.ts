import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { TablesService } from '../../tables.service';
import { CreateZoneDto, UpdateZoneDto } from '../../core/dto/zone.dto';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../../common/guards/permissions.guard';
import { Permissions } from '../../../../common/decorators/permissions.decorator';
import { GetUser } from '../../../../common/decorators/get-user.decorator';
import { PERMISSIONS } from '../../../../common/constants/permissions.constant';
import { JwtPayload } from '../../../auth/core/interfaces/jwt-payload.interface';

@ApiTags('Tables & Zones')
@ApiBearerAuth()
@Controller({ path: 'zones', version: '1' })
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ZonesController {
  constructor(private readonly tablesService: TablesService) {}

  @Get()
  @Permissions(PERMISSIONS.TABLE.VIEW)
  @ApiOperation({ summary: 'List all cafe zones (Non-Smoking, Smoking, VIP, Outdoor)' })
  findAll() {
    return this.tablesService.findAllZones();
  }

  @Post()
  @Permissions(PERMISSIONS.TABLE.ADD)
  @ApiOperation({ summary: 'Create a new dining zone' })
  create(@Body() dto: CreateZoneDto, @GetUser() user: JwtPayload) {
    return this.tablesService.createZone(dto, user.userId);
  }

  @Patch(':id')
  @Permissions(PERMISSIONS.TABLE.UPDATE)
  @ApiOperation({ summary: 'Update a dining zone' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateZoneDto,
    @GetUser() user: JwtPayload,
  ) {
    return this.tablesService.updateZone(id, dto, user.userId);
  }
}
