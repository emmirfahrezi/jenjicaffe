import { Module } from '@nestjs/common';
import { PublicWebController } from './controllers/v1/public-web.controller';
import { MenusModule } from '@modules/menus/menus.module';
import { TablesModule } from '@modules/tables/tables.module';
import { OrdersModule } from '@modules/orders/orders.module';

@Module({
  imports: [MenusModule, TablesModule, OrdersModule],
  controllers: [PublicWebController],
})
export class PublicWebModule {}
