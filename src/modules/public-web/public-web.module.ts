import { Module } from '@nestjs/common';
import { PublicWebController } from './controllers/v1/public-web.controller';
import { MenusModule } from '../menus/menus.module';
import { TablesModule } from '../tables/tables.module';
import { OrdersModule } from '../orders/orders.module';

@Module({
  imports: [MenusModule, TablesModule, OrdersModule],
  controllers: [PublicWebController],
})
export class PublicWebModule {}
