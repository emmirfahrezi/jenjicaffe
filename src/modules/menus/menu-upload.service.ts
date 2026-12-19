import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@common/prisma/prisma.service';
import { AuditService } from '@modules/audit/audit.service';
import { CloudinaryService } from '@modules/uploads/cloudinary.service';
import { UploadFolder } from '@modules/uploads/core/dto/upload.dto';

@Injectable()
export class MenuUploadService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinaryService: CloudinaryService,
    private readonly auditService: AuditService,
  ) {}

  async uploadMenuImage(menuId: string, file: Express.Multer.File, actorId: number) {
    const menu = await this.prisma.menuItem.findFirst({
      where: { id: menuId, deleted_at: null },
    });

    if (!menu) {
      throw new NotFoundException(`Menu item ${menuId} not found`);
    }

    const oldImageUrl = menu.image_url;
    const uploaded = await this.cloudinaryService.uploadImage(file, UploadFolder.MENUS);

    try {
      const updated = await this.prisma.menuItem.update({
        where: { id: menuId },
        data: { image_url: uploaded.url },
      });

      await this.auditService.record({
        actor_id: actorId,
        action: 'MENU_IMAGE_UPLOAD',
        entity_type: 'MENU_ITEM',
        entity_id: menuId,
        before_data: { image_url: oldImageUrl },
        after_data: { image_url: updated.image_url, public_id: uploaded.public_id },
      });

      // Clean up previous Cloudinary image after DB commit succeeds
      if (oldImageUrl && oldImageUrl !== updated.image_url) {
        await this.cloudinaryService.deleteImageByUrl(oldImageUrl);
      }

      return {
        id: updated.id,
        image_url: updated.image_url,
        public_id: uploaded.public_id,
      };
    } catch (error) {
      // Roll back newly uploaded Cloudinary image if DB update fails
      await this.cloudinaryService.deleteImage(uploaded.public_id).catch(() => undefined);
      throw error;
    }
  }

  async deleteMenuImage(menuId: string, actorId: number) {
    const menu = await this.prisma.menuItem.findFirst({
      where: { id: menuId, deleted_at: null },
    });

    if (!menu) {
      throw new NotFoundException(`Menu item ${menuId} not found`);
    }

    if (!menu.image_url) {
      throw new NotFoundException(`Menu item ${menuId} does not have an image`);
    }

    const oldImageUrl = menu.image_url;

    await this.prisma.menuItem.update({
      where: { id: menuId },
      data: { image_url: null },
    });

    await this.auditService.record({
      actor_id: actorId,
      action: 'MENU_IMAGE_DELETE',
      entity_type: 'MENU_ITEM',
      entity_id: menuId,
      before_data: { image_url: oldImageUrl },
      after_data: { image_url: null },
    });

    await this.cloudinaryService.deleteImageByUrl(oldImageUrl);

    return {
      id: menuId,
      image_url: null,
      deleted: true,
    };
  }
}
