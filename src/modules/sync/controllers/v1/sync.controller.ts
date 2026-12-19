import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SyncService } from '../../sync.service';
import { SyncBatchDto } from '../../core/dto/sync.dto';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../../common/guards/permissions.guard';
import { Permissions } from '../../../../common/decorators/permissions.decorator';
import { GetUser } from '../../../../common/decorators/get-user.decorator';
import { PERMISSIONS } from '../../../../common/constants/permissions.constant';
import { JwtPayload } from '../../../auth/core/interfaces/jwt-payload.interface';

@ApiTags('Offline Sync (PWA)')
@ApiBearerAuth()
@Controller({ path: 'sync', version: '1' })
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class SyncController {
  constructor(private readonly syncService: SyncService) {}

  @Get('bootstrap')
  @Permissions(PERMISSIONS.ORDER.SYNC_OFFLINE)
  @ApiOperation({
    summary: 'Download full POS master snapshot (menus, tables, settings, offline PIN verifiers) for IndexedDB',
  })
  bootstrap() {
    return this.syncService.getBootstrapData();
  }

  @Post('batch')
  @Permissions(PERMISSIONS.ORDER.SYNC_OFFLINE)
  @ApiOperation({
    summary: 'Sync queued offline POS events FIFO with idempotency & conflict flagging (anti menu nyangkut)',
  })
  syncBatch(@Body() dto: SyncBatchDto, @GetUser() user: JwtPayload) {
    return this.syncService.processBatch(dto, user);
  }
}
