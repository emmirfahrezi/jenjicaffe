import { Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AlertStatus, Station } from '@prisma/client';
import { AiAlertsService } from '../../ai-alerts.service';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../../common/guards/permissions.guard';
import { Permissions } from '../../../../common/decorators/permissions.decorator';
import { GetUser } from '../../../../common/decorators/get-user.decorator';
import { PERMISSIONS } from '../../../../common/constants/permissions.constant';
import { JwtPayload } from '../../../auth/core/interfaces/jwt-payload.interface';

@ApiTags('AI Stock Warning (BE -> Gemini AI)')
@ApiBearerAuth()
@Controller({ path: 'ai-alerts', version: '1' })
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AiAlertsController {
  constructor(private readonly aiAlertsService: AiAlertsService) {}

  @Get()
  @Permissions(PERMISSIONS.AI_ALERT.VIEW)
  @ApiOperation({ summary: 'List AI stock warnings & restock recommendations (station-scoped)' })
  @ApiQuery({ name: 'status', required: false, enum: AlertStatus })
  @ApiQuery({ name: 'station', required: false, enum: Station })
  findAll(
    @Query('status') status?: AlertStatus,
    @Query('station') station?: Station,
    @GetUser() user?: JwtPayload,
  ) {
    return this.aiAlertsService.findAll({ status, station }, user!);
  }

  @Post('trigger')
  @Permissions(PERMISSIONS.AI_ALERT.TRIGGER)
  @ApiOperation({
    summary: 'Evaluate low-stock Limited Items & Raw Materials via Gemini AI (with rule-based fallback)',
  })
  trigger(@GetUser() user: JwtPayload) {
    const stationScope = user.station !== Station.ALL ? user.station : undefined;
    return this.aiAlertsService.evaluateLowStockItems(stationScope);
  }

  @Patch(':id/acknowledge')
  @Permissions(PERMISSIONS.AI_ALERT.ACKNOWLEDGE)
  @ApiOperation({ summary: 'Mark an AI stock alert as acknowledged' })
  acknowledge(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: JwtPayload) {
    return this.aiAlertsService.acknowledge(id, user);
  }
}
