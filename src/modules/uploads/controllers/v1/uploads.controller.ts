import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../../common/guards/permissions.guard';
import { ApiSuccessResponse } from '../../../../common/decorators/api-response.decorator';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  CloudinaryService,
  MAX_IMAGE_FILE_SIZE_BYTES,
} from '../../cloudinary.service';
import {
  DeleteImageDto,
  UploadFolder,
  UploadImageBodyDto,
  UploadImageResponseDto,
} from '../../core/dto/upload.dto';

@ApiTags('Uploads (Cloudinary)')
@ApiBearerAuth()
@Controller({ path: 'uploads', version: '1' })
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class UploadsController {
  constructor(private readonly cloudinaryService: CloudinaryService) {}

  @Post('image')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Upload an image to Cloudinary (returns secure_url for menus, receipts, or general)',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Image file (JPEG, PNG, or WEBP, max 5 MB)',
        },
        folder: {
          type: 'string',
          enum: Object.values(UploadFolder),
          default: UploadFolder.GENERAL,
          description: 'Subfolder inside jenjicafe/ (menus, receipts, general)',
        },
      },
    },
  })
  @ApiSuccessResponse(UploadImageResponseDto)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_IMAGE_FILE_SIZE_BYTES },
      fileFilter: (_req, file, cb) => {
        if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) {
          return cb(
            new BadRequestException(
              `Unsupported image type "${file.mimetype}". Allowed types: JPEG, PNG, WEBP`,
            ),
            false,
          );
        }
        cb(null, true);
      },
    }),
  )
  uploadImage(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: UploadImageBodyDto,
  ): Promise<UploadImageResponseDto> {
    return this.cloudinaryService.uploadImage(file, body.folder ?? UploadFolder.GENERAL);
  }

  @Delete('image')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete an uploaded image from Cloudinary by public_id' })
  deleteImage(@Body() dto: DeleteImageDto) {
    return this.cloudinaryService.deleteImage(dto.public_id);
  }
}
