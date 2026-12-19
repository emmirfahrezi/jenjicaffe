import { Module } from '@nestjs/common';
import { UploadsModule } from '@modules/uploads/uploads.module';
import { MenusService } from './menus.service';
import { MenuUploadService } from './menu-upload.service';
import { MenusController } from './controllers/v1/menus.controller';
import { MenuUploadController } from './controllers/v1/menu-upload.controller';

@Module({
  imports: [UploadsModule],
  controllers: [MenusController, MenuUploadController],
  providers: [MenusService, MenuUploadService],
  exports: [MenusService, MenuUploadService],
})
export class MenusModule {}
