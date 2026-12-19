import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Station } from '@prisma/client';
import { MenusService } from '../../menus.service';
import {
  CreateMenuCategoryDto,
  CreateMenuItemDto,
  RestockMenuItemDto,
  UpdateMenuCategoryDto,
  UpdateMenuItemDto,
} from '../../core/dto/menu.dto';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../../common/guards/permissions.guard';
import { Permissions } from '../../../../common/decorators/permissions.decorator';
import { GetUser } from '../../../../common/decorators/get-user.decorator';
import { PERMISSIONS } from '../../../../common/constants/permissions.constant';
import { JwtPayload } from '../../../auth/core/interfaces/jwt-payload.interface';

@ApiTags('Menus & Limited Stock')
@ApiBearerAuth()
@Controller({ path: 'menus', version: '1' })
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class MenusController {
  constructor(private readonly menusService: MenusService) {}

  @Get('categories')
  @Permissions(PERMISSIONS.MENU.VIEW)
  @ApiOperation({ summary: 'List all menu categories' })
  findAllCategories() {
    return this.menusService.findAllCategories();
  }

  @Post('categories')
  @Permissions(PERMISSIONS.MENU.ADD)
  @ApiOperation({ summary: 'Create a menu category' })
  createCategory(@Body() dto: CreateMenuCategoryDto, @GetUser() user: JwtPayload) {
    return this.menusService.createCategory(dto, user.userId);
  }

  @Patch('categories/:id')
  @Permissions(PERMISSIONS.MENU.UPDATE)
  @ApiOperation({ summary: 'Update a menu category' })
  updateCategory(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMenuCategoryDto,
    @GetUser() user: JwtPayload,
  ) {
    return this.menusService.updateCategory(id, dto, user.userId);
  }

  @Get()
  @Permissions(PERMISSIONS.MENU.VIEW)
  @ApiOperation({ summary: 'List menu items with real-time Limited/Sold Out status' })
  @ApiQuery({ name: 'category_id', required: false })
  @ApiQuery({ name: 'station', required: false, enum: Station })
  @ApiQuery({ name: 'is_limited_stock', required: false, type: Boolean })
  @ApiQuery({ name: 'search', required: false })
  findAll(
    @Query('category_id') category_id?: string,
    @Query('station') station?: Station,
    @Query('is_limited_stock') is_limited_stock?: boolean,
    @Query('search') search?: string,
  ) {
    return this.menusService.findAllMenuItems({
      category_id,
      station,
      is_limited_stock,
      search,
    });
  }

  @Post()
  @Permissions(PERMISSIONS.MENU.ADD)
  @ApiOperation({ summary: 'Create a menu item (supports Limited Item stock tracking)' })
  create(@Body() dto: CreateMenuItemDto, @GetUser() user: JwtPayload) {
    return this.menusService.createMenuItem(dto, user.userId);
  }

  @Patch(':id')
  @Permissions(PERMISSIONS.MENU.UPDATE)
  @ApiOperation({ summary: 'Update menu item details or price (recorded in Audit Trail)' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMenuItemDto,
    @GetUser() user: JwtPayload,
  ) {
    return this.menusService.updateMenuItem(id, dto, user.userId);
  }

  @Post(':id/restock')
  @Permissions(PERMISSIONS.MENU.MANAGE_STOCK)
  @ApiOperation({
    summary: 'Restock a Limited Item menu (station-scoped for Head Kitchen / Head Bar)',
  })
  restock(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RestockMenuItemDto,
    @GetUser() user: JwtPayload,
  ) {
    return this.menusService.restockMenuItem(id, dto, user);
  }

  @Delete(':id')
  @Permissions(PERMISSIONS.MENU.DELETE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft delete a menu item' })
  remove(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: JwtPayload) {
    return this.menusService.softDeleteMenuItem(id, user.userId);
  }
}
