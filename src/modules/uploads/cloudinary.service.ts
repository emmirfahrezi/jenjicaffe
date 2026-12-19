import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary, UploadApiResponse } from 'cloudinary';
import { UploadFolder, UploadImageResponseDto } from './core/dto/upload.dto';

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_IMAGE_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const CLOUDINARY_ROOT_FOLDER = 'jenjicafe';

@Injectable()
export class CloudinaryService implements OnModuleInit {
  private readonly logger = new Logger(CloudinaryService.name);
  private configured = false;

  constructor(private readonly configService: ConfigService) {}

  onModuleInit() {
    this.configure();
  }

  private configure() {
    const cloudinaryUrl = this.configService.get<string>('cloudinary.url');
    const cloudName = this.configService.get<string>('cloudinary.cloudName');
    const apiKey = this.configService.get<string>('cloudinary.apiKey');
    const apiSecret = this.configService.get<string>('cloudinary.apiSecret');

    if (cloudinaryUrl) {
      try {
        const parsed = new URL(cloudinaryUrl);
        cloudinary.config({
          cloud_name: parsed.hostname,
          api_key: decodeURIComponent(parsed.username),
          api_secret: decodeURIComponent(parsed.password),
          secure: true,
        });
        this.configured = true;
        this.logger.log(`✅ Cloudinary configured (cloud: ${parsed.hostname})`);
        return;
      } catch (err) {
        this.logger.error('Invalid CLOUDINARY_URL format', err);
      }
    }

    if (cloudName && apiKey && apiSecret) {
      cloudinary.config({
        cloud_name: cloudName,
        api_key: apiKey,
        api_secret: apiSecret,
        secure: true,
      });
      this.configured = true;
      this.logger.log(`✅ Cloudinary configured (cloud: ${cloudName})`);
      return;
    }

    this.logger.warn('⚠️ Cloudinary credentials are not configured; image uploads are disabled');
  }

  private ensureConfigured() {
    if (!this.configured) {
      this.configure();
    }
    if (!this.configured) {
      throw new InternalServerErrorException('Cloudinary is not configured on the server');
    }
  }

  async uploadImage(
    file: Express.Multer.File,
    folder: UploadFolder = UploadFolder.GENERAL,
  ): Promise<UploadImageResponseDto> {
    this.ensureConfigured();

    if (!file || !file.buffer || file.size === 0) {
      throw new BadRequestException('Image file is required');
    }

    if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) {
      throw new BadRequestException(
        `Unsupported image type "${file.mimetype}". Allowed types: JPEG, PNG, WEBP`,
      );
    }

    if (file.size > MAX_IMAGE_FILE_SIZE_BYTES) {
      throw new BadRequestException('Image file size must not exceed 5 MB');
    }

    const targetFolder = `${CLOUDINARY_ROOT_FOLDER}/${folder}`;

    const uploadResult = await new Promise<UploadApiResponse>((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder: targetFolder,
          resource_type: 'image',
          unique_filename: true,
          overwrite: false,
        },
        (error, result) => {
          if (error || !result) {
            return reject(
              new InternalServerErrorException(
                error?.message || 'Failed to upload image to Cloudinary',
              ),
            );
          }
          resolve(result);
        },
      );

      uploadStream.end(file.buffer);
    });

    return {
      url: uploadResult.secure_url,
      public_id: uploadResult.public_id,
      format: uploadResult.format,
      width: uploadResult.width,
      height: uploadResult.height,
      bytes: uploadResult.bytes,
      folder: targetFolder,
    };
  }

  async deleteImage(publicId: string): Promise<{ deleted: boolean; public_id: string }> {
    this.ensureConfigured();

    if (!publicId || !publicId.startsWith(`${CLOUDINARY_ROOT_FOLDER}/`)) {
      throw new BadRequestException(
        `Invalid public_id. Must belong to "${CLOUDINARY_ROOT_FOLDER}/" folder`,
      );
    }

    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
    });

    return {
      deleted: result.result === 'ok',
      public_id: publicId,
    };
  }

  extractPublicIdFromUrl(url: string): string | null {
    if (!url || !url.includes('res.cloudinary.com') || !url.includes('/upload/')) {
      return null;
    }

    try {
      const parsed = new URL(url);
      const afterUpload = parsed.pathname.split('/upload/')[1];
      if (!afterUpload) return null;

      const segments = afterUpload.split('/').filter(Boolean);
      if (segments.length > 1 && /^v\d+$/.test(segments[0])) {
        segments.shift();
      }

      const pathWithExt = decodeURIComponent(segments.join('/'));
      const dotIndex = pathWithExt.lastIndexOf('.');
      const publicId = dotIndex > 0 ? pathWithExt.slice(0, dotIndex) : pathWithExt;

      if (!publicId.startsWith(`${CLOUDINARY_ROOT_FOLDER}/`)) {
        return null;
      }

      return publicId;
    } catch {
      return null;
    }
  }

  async deleteImageByUrl(url: string): Promise<boolean> {
    const publicId = this.extractPublicIdFromUrl(url);
    if (!publicId) {
      return false;
    }

    try {
      const res = await this.deleteImage(publicId);
      return res.deleted;
    } catch (err) {
      this.logger.warn(`Failed to delete old Cloudinary image (${publicId}): ${err}`);
      return false;
    }
  }
}
