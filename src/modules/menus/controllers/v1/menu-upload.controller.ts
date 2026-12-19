import {
  BadRequestException,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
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
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../../common/guards/permissions.guard';
import { Permissions } from '../../../../common/decorators/permissions.decorator';
import { GetUser } from '../../../../common/decorators/get-user.decorator';
import { PERMISSIONS } from '../../../../common/constants/permissions.constant';
import { JwtPayload } from '../../../auth/core/interfaces/jwt-payload.interface';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_FILE_SIZE_BYTES,
} from '../../../uploads/cloudinary.service';
import { MenuUploadService } from '../../menu-upload.service';

@ApiTags('Menus & Limited Stock')
@ApiBearerAuth()
@Controller({ path: 'menus', version: '1' })
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class MenuUploadController {
  constructor(private readonly menuUploadService: MenuUploadService) {}

  @Post(':id/upload-image')
  @Permissions(PERMISSIONS.MENU.UPDATE)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Upload or replace image for a specific Menu Item by ID (via Cloudinary)',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['image'],
      properties: {
        image: {
          type: 'string',
          format: 'binary',
          description: 'Menu image file (JPEG, PNG, or WEBP, max 5 MB)',
        },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Menu image uploaded and linked to menu item' })
  @ApiResponse({ status: 404, description: 'Menu item not found' })
  @UseInterceptors(
    FileInterceptor('image', {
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
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File,
    @GetUser() user: JwtPayload,
  ) {
    return this.menuUploadService.uploadMenuImage(id, file, user.userId);
  }

  @Delete(':id/upload-image')
  @Permissions(PERMISSIONS.MENU.UPDATE)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete image linked to a specific Menu Item by ID (via Cloudinary)' })
  @ApiResponse({ status: 200, description: 'Menu image deleted from Cloudinary and menu item' })
  @ApiResponse({ status: 404, description: 'Menu item or image not found' })
  deleteImage(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: JwtPayload) {
    return this.menuUploadService.deleteMenuImage(id, user.userId);
  }
}
