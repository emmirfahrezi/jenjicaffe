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
import { InventoryItemType, Station } from '@prisma/client';
import { InventoryService } from '../../inventory.service';
import {
  AdjustRawMaterialDto,
  CreateRawMaterialDto,
  UpdateRawMaterialDto,
} from '../../core/dto/inventory.dto';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../../common/guards/permissions.guard';
import { Permissions } from '../../../../common/decorators/permissions.decorator';
import { GetUser } from '../../../../common/decorators/get-user.decorator';
import { PERMISSIONS } from '../../../../common/constants/permissions.constant';
import { JwtPayload } from '../../../auth/core/interfaces/jwt-payload.interface';

@ApiTags('Inventory & Stock Ledger')
@ApiBearerAuth()
@Controller({ path: 'inventory', version: '1' })
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get('materials')
  @Permissions(PERMISSIONS.INVENTORY.VIEW)
  @ApiOperation({ summary: 'List raw materials (station-scoped for Head Kitchen / Head Bar)' })
  @ApiQuery({ name: 'station', required: false, enum: Station })
  @ApiQuery({ name: 'low_stock_only', required: false, type: Boolean })
  findAllMaterials(
    @Query('station') station?: Station,
    @Query('low_stock_only') low_stock_only?: boolean,
    @GetUser() user?: JwtPayload,
  ) {
    return this.inventoryService.findAllMaterials({ station, low_stock_only }, user!);
  }

  @Post('materials')
  @Permissions(PERMISSIONS.INVENTORY.ADD)
  @ApiOperation({ summary: 'Create a raw material master record' })
  createMaterial(@Body() dto: CreateRawMaterialDto, @GetUser() user: JwtPayload) {
    return this.inventoryService.createMaterial(dto, user);
  }

  @Patch('materials/:id')
  @Permissions(PERMISSIONS.INVENTORY.ADJUST)
  @ApiOperation({ summary: 'Update raw material metadata / threshold / unit cost' })
  updateMaterial(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRawMaterialDto,
    @GetUser() user: JwtPayload,
  ) {
    return this.inventoryService.updateMaterial(id, dto, user);
  }

  @Post('materials/:id/adjust')
  @Permissions(PERMISSIONS.INVENTORY.ADJUST)
  @ApiOperation({
    summary: 'Record raw material usage / opname (triggers async AI stock check when below threshold)',
  })
  adjustMaterial(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdjustRawMaterialDto,
    @GetUser() user: JwtPayload,
  ) {
    return this.inventoryService.adjustMaterialStock(id, dto, user);
  }

  @Get('ledgers')
  @Permissions(PERMISSIONS.INVENTORY.VIEW_LEDGER)
  @ApiOperation({ summary: 'View immutable stock mutation ledger (Menu Limited Items & Raw Materials)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'item_type', required: false, enum: InventoryItemType })
  @ApiQuery({ name: 'menu_item_id', required: false })
  @ApiQuery({ name: 'raw_material_id', required: false })
  findLedgers(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('item_type') item_type?: InventoryItemType,
    @Query('menu_item_id') menu_item_id?: string,
    @Query('raw_material_id') raw_material_id?: string,
    @GetUser() user?: JwtPayload,
  ) {
    return this.inventoryService.findLedgers(
      {
        page: page ? Number(page) : 1,
        limit: limit ? Number(limit) : 30,
        item_type,
        menu_item_id,
        raw_material_id,
      },
      user!,
    );
  }
}
