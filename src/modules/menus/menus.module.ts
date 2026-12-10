import { Module } from '@nestjs/common';
import { MenusService } from './menus.service';
import { MenusController } from './controllers/v1/menus.controller';

@Module({
  controllers: [MenusController],
  providers: [MenusService],
  exports: [MenusService],
})
export class MenusModule {}
