import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Station } from '@prisma/client';
import { Public } from '../../../../common/decorators/public.decorator';
import { PrismaService } from '../../../../common/prisma/prisma.service';
import { MenusService } from '../../../menus/menus.service';
import { TablesService } from '../../../tables/tables.service';
import { OrdersService } from '../../../orders/orders.service';
import { CreatePublicQrOrderDto } from '../../../orders/core/dto/order.dto';

@ApiTags('Public Web & SEO')
@Controller({ path: 'public', version: '1' })
export class PublicWebController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly menusService: MenusService,
    private readonly tablesService: TablesService,
    private readonly ordersService: OrdersService,
  ) {}

  @Public()
  @Get('cafe-info')
  @ApiOperation({ summary: 'Public Landing Page info, Biru Statement theme & SEO metadata' })
  async getCafeInfo() {
    const settings = await this.prisma.systemSetting.findMany({
      where: {
        key: { in: ['BRAND_THEME', 'CAFE_TIMEZONE', 'TAX_PERCENT', 'SERVICE_CHARGE_PERCENT'] },
      },
    });
    const map = Object.fromEntries(settings.map((s) => [s.key, s.value]));

    return {
      name: 'Jenji Cafe',
      tagline: 'Coffee, Artisan Pastry & Comfort Space',
      theme: map['BRAND_THEME'] ?? {
        name: 'Biru Statement',
        primaryColor: '#1D4ED8',
        secondaryColor: '#0F172A',
        accentColor: '#38BDF8',
      },
      timezone: map['CAFE_TIMEZONE'] ?? 'Asia/Jakarta',
      tax_percent: map['TAX_PERCENT'] ?? 10,
      service_charge_percent: map['SERVICE_CHARGE_PERCENT'] ?? 0,
      seo: {
        title: 'Jenji Cafe — Signature Coffee & Artisan Pastry',
        description:
          'Nikmati kopi spesialti, croissant hangat terbatas harian, serta area Non-Smoking & Smoking yang nyaman di Jenji Cafe.',
        schema_type: 'CafeOrCoffeeShop',
      },
    };
  }

  @Public()
  @Get('menus')
  @ApiOperation({ summary: 'Public real-time menu catalog with Limited/Sold Out badges' })
  @ApiQuery({ name: 'category_id', required: false })
  @ApiQuery({ name: 'station', required: false, enum: Station })
  @ApiQuery({ name: 'search', required: false })
  async getPublicMenus(
    @Query('category_id') category_id?: string,
    @Query('station') station?: Station,
    @Query('search') search?: string,
  ) {
    const [categories, items] = await Promise.all([
      this.menusService.findAllCategories(true),
      this.menusService.findAllMenuItems({
        category_id,
        station,
        search,
        only_active_category: true,
      }),
    ]);

    return { categories, items };
  }

  @Public()
  @Get('menus/:slug')
  @ApiOperation({ summary: 'Public SEO detail page for a single menu item' })
  getPublicMenuBySlug(@Param('slug') slug: string) {
    return this.menusService.findBySlug(slug);
  }

  @Public()
  @Get('tables/availability')
  @ApiOperation({ summary: 'Public table availability summary grouped by Non-Smoking / Smoking zones' })
  getPublicTableAvailability() {
    return this.tablesService.getPublicAvailability();
  }

  @Public()
  @Get('tables/:qrToken')
  @ApiOperation({ summary: 'Resolve QR token on dining table for Self-Order + QRIS Dinamis' })
  resolveTableByQr(@Param('qrToken') qrToken: string) {
    return this.tablesService.resolveByQrToken(qrToken);
  }

  @Public()
  @Post('tables/:qrToken/orders')
  @ApiOperation({ summary: 'Customer QR Self-Order checkout -> generates Midtrans Dynamic QRIS' })
  createPublicQrOrder(
    @Param('qrToken') qrToken: string,
    @Body() dto: CreatePublicQrOrderDto,
  ) {
    return this.ordersService.createPublicQrOrder(qrToken, dto);
  }

  @Public()
  @Get('orders/:orderId/payment-status')
  @ApiOperation({ summary: 'Poll real-time QRIS payment settlement status for customer phone' })
  getPublicOrderPaymentStatus(@Param('orderId', ParseUUIDPipe) orderId: string) {
    return this.ordersService.getPublicOrderPaymentStatus(orderId);
  }
}
