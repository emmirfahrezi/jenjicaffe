import { NotFoundException } from '@nestjs/common';
import { MenuUploadService } from './menu-upload.service';
import { UploadFolder } from '@modules/uploads/core/dto/upload.dto';

describe('MenuUploadService', () => {
  let service: MenuUploadService;
  let prisma: any;
  let cloudinaryService: any;
  let auditService: any;

  const fakeFile = {
    mimetype: 'image/png',
    size: 1024,
    buffer: Buffer.from('png-data'),
  } as Express.Multer.File;

  beforeEach(() => {
    prisma = {
      menuItem: {
        findFirst: jest.fn(),
        update: jest.fn(),
      },
    };
    cloudinaryService = {
      uploadImage: jest.fn(),
      deleteImage: jest.fn().mockResolvedValue({ deleted: true }),
      deleteImageByUrl: jest.fn().mockResolvedValue(true),
    };
    auditService = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    service = new MenuUploadService(prisma, cloudinaryService, auditService);
  });

  it('uploads new image, updates menu item, and cleans up old Cloudinary image', async () => {
    const oldUrl = 'https://res.cloudinary.com/oiadla1z/image/upload/v1/jenjicafe/menus/old.png';
    const newUrl = 'https://res.cloudinary.com/oiadla1z/image/upload/v2/jenjicafe/menus/new.png';

    prisma.menuItem.findFirst.mockResolvedValue({ id: 'menu-1', image_url: oldUrl });
    cloudinaryService.uploadImage.mockResolvedValue({
      url: newUrl,
      public_id: 'jenjicafe/menus/new',
    });
    prisma.menuItem.update.mockResolvedValue({ id: 'menu-1', image_url: newUrl });

    const res = await service.uploadMenuImage('menu-1', fakeFile, 1);

    expect(res).toEqual({
      id: 'menu-1',
      image_url: newUrl,
      public_id: 'jenjicafe/menus/new',
    });
    expect(cloudinaryService.uploadImage).toHaveBeenCalledWith(fakeFile, UploadFolder.MENUS);
    expect(cloudinaryService.deleteImageByUrl).toHaveBeenCalledWith(oldUrl);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'MENU_IMAGE_UPLOAD', entity_id: 'menu-1' }),
    );
  });

  it('rolls back newly uploaded Cloudinary image when DB update fails', async () => {
    prisma.menuItem.findFirst.mockResolvedValue({ id: 'menu-1', image_url: null });
    cloudinaryService.uploadImage.mockResolvedValue({
      url: 'https://res.cloudinary.com/oiadla1z/image/upload/v2/jenjicafe/menus/orphan.png',
      public_id: 'jenjicafe/menus/orphan',
    });
    prisma.menuItem.update.mockRejectedValue(new Error('DB error'));

    await expect(service.uploadMenuImage('menu-1', fakeFile, 1)).rejects.toThrow('DB error');
    expect(cloudinaryService.deleteImage).toHaveBeenCalledWith('jenjicafe/menus/orphan');
  });

  it('throws NotFoundException when menu item does not exist', async () => {
    prisma.menuItem.findFirst.mockResolvedValue(null);

    await expect(service.uploadMenuImage('missing-id', fakeFile, 1)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('deletes linked image from DB and Cloudinary', async () => {
    const existingUrl = 'https://res.cloudinary.com/oiadla1z/image/upload/v1/jenjicafe/menus/latte.png';
    prisma.menuItem.findFirst.mockResolvedValue({ id: 'menu-1', image_url: existingUrl });
    prisma.menuItem.update.mockResolvedValue({ id: 'menu-1', image_url: null });

    const res = await service.deleteMenuImage('menu-1', 1);

    expect(res).toEqual({ id: 'menu-1', image_url: null, deleted: true });
    expect(prisma.menuItem.update).toHaveBeenCalledWith({
      where: { id: 'menu-1' },
      data: { image_url: null },
    });
    expect(cloudinaryService.deleteImageByUrl).toHaveBeenCalledWith(existingUrl);
  });

  it('throws NotFoundException when deleting image on menu item without image', async () => {
    prisma.menuItem.findFirst.mockResolvedValue({ id: 'menu-1', image_url: null });

    await expect(service.deleteMenuImage('menu-1', 1)).rejects.toThrow(NotFoundException);
  });
});
