import { BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';
import { CloudinaryService } from './cloudinary.service';
import { UploadFolder } from './core/dto/upload.dto';

jest.mock('cloudinary', () => ({
  v2: {
    config: jest.fn(),
    uploader: {
      upload_stream: jest.fn(),
      destroy: jest.fn(),
    },
  },
}));

describe('CloudinaryService', () => {
  let service: CloudinaryService;
  let configService: jest.Mocked<ConfigService>;

  beforeEach(() => {
    jest.clearAllMocks();
    configService = {
      get: jest.fn((key: string) => {
        if (key === 'cloudinary.url') {
          return 'cloudinary://123456789012345:secret-key@testcloud';
        }
        return undefined;
      }),
    } as unknown as jest.Mocked<ConfigService>;

    service = new CloudinaryService(configService);
    service.onModuleInit();
  });

  it('configures Cloudinary from CLOUDINARY_URL on module init', () => {
    expect(cloudinary.config).toHaveBeenCalledWith({
      cloud_name: 'testcloud',
      api_key: '123456789012345',
      api_secret: 'secret-key',
      secure: true,
    });
  });

  it('uploads valid image buffer to jenjicafe/<folder>', async () => {
    (cloudinary.uploader.upload_stream as jest.Mock).mockImplementation((_opts, cb) => ({
      end: jest.fn(() =>
        cb(null, {
          secure_url: 'https://res.cloudinary.com/testcloud/image/upload/v1/jenjicafe/menus/latte.png',
          public_id: 'jenjicafe/menus/latte',
          format: 'png',
          width: 800,
          height: 600,
          bytes: 12345,
        }),
      ),
    }));

    const fakeFile = {
      mimetype: 'image/png',
      size: 12345,
      buffer: Buffer.from('fake-png-bytes'),
    } as Express.Multer.File;

    const result = await service.uploadImage(fakeFile, UploadFolder.MENUS);

    expect(result).toEqual({
      url: 'https://res.cloudinary.com/testcloud/image/upload/v1/jenjicafe/menus/latte.png',
      public_id: 'jenjicafe/menus/latte',
      format: 'png',
      width: 800,
      height: 600,
      bytes: 12345,
      folder: 'jenjicafe/menus',
    });
    expect(cloudinary.uploader.upload_stream).toHaveBeenCalledWith(
      expect.objectContaining({ folder: 'jenjicafe/menus', resource_type: 'image' }),
      expect.any(Function),
    );
  });

  it('rejects unsupported file mime types', async () => {
    const fakeFile = {
      mimetype: 'application/pdf',
      size: 1000,
      buffer: Buffer.from('pdf'),
    } as Express.Multer.File;

    await expect(service.uploadImage(fakeFile, UploadFolder.RECEIPTS)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects deleting public_id outside jenjicafe/ prefix', async () => {
    await expect(service.deleteImage('other-app/photo')).rejects.toThrow(BadRequestException);
  });

  it('deletes image within jenjicafe/ folder', async () => {
    (cloudinary.uploader.destroy as jest.Mock).mockResolvedValue({ result: 'ok' });

    const res = await service.deleteImage('jenjicafe/menus/latte');
    expect(res).toEqual({ deleted: true, public_id: 'jenjicafe/menus/latte' });
  });

  it('throws InternalServerErrorException when Cloudinary credentials are missing', async () => {
    const emptyConfig = { get: jest.fn(() => undefined) } as unknown as jest.Mocked<ConfigService>;
    const unconfiguredService = new CloudinaryService(emptyConfig);

    const fakeFile = {
      mimetype: 'image/jpeg',
      size: 100,
      buffer: Buffer.from('jpg'),
    } as Express.Multer.File;

    await expect(unconfiguredService.uploadImage(fakeFile)).rejects.toThrow(
      InternalServerErrorException,
    );
  });

  it('extracts public_id from Cloudinary secure_url within jenjicafe/ folder', () => {
    expect(
      service.extractPublicIdFromUrl(
        'https://res.cloudinary.com/oiadla1z/image/upload/v1734619200/jenjicafe/menus/latte.webp',
      ),
    ).toBe('jenjicafe/menus/latte');

    expect(
      service.extractPublicIdFromUrl(
        'https://res.cloudinary.com/oiadla1z/image/upload/v1/other-app/pic.jpg',
      ),
    ).toBeNull();
  });
});
