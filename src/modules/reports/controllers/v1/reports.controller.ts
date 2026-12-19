import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { ReportsService } from '../../reports.service';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../../common/guards/permissions.guard';
import { Permissions } from '../../../../common/decorators/permissions.decorator';
import { GetUser } from '../../../../common/decorators/get-user.decorator';
import { PERMISSIONS } from '../../../../common/constants/permissions.constant';
import { JwtPayload } from '../../../auth/core/interfaces/jwt-payload.interface';

@ApiTags('Dashboard, Daily Report & Finance')
@ApiBearerAuth()
@Controller({ version: '1' })
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('dashboard/summary')
  @Permissions(PERMISSIONS.REPORT.VIEW_DASHBOARD)
  @ApiOperation({ summary: 'Get real-time Admin / Head Kitchen / Head Bar dashboard KPI summary' })
  getDashboardSummary(@GetUser() user: JwtPayload) {
    return this.reportsService.getDashboardSummary(user);
  }

  @Get('reports/daily')
  @Permissions(PERMISSIONS.REPORT.VIEW_DAILY)
  @ApiOperation({
    summary: 'Get Daily Closing Report (Gross/Net Sales, Payment Breakdown, Shift Modal 200rb, Waste, Purchasing)',
  })
  @ApiQuery({ name: 'date', required: false, example: '2026-12-11', description: 'WIB business date YYYY-MM-DD' })
  getDailyReport(@Query('date') date?: string) {
    return this.reportsService.getDailyClosingReport(date);
  }

  @Get('reports/cash-flow')
  @Permissions(PERMISSIONS.REPORT.VIEW_CASH_FLOW)
  @ApiOperation({ summary: 'Get Cash Flow report (CASH_IN sales vs CASH_OUT purchasing/petty cash/refunds)' })
  @ApiQuery({ name: 'from', required: false, example: '2026-12-01' })
  @ApiQuery({ name: 'to', required: false, example: '2026-12-11' })
  getCashFlow(@Query('from') from?: string, @Query('to') to?: string) {
    return this.reportsService.getCashFlowReport(from, to);
  }

  @Get('reports/export')
  @Permissions(PERMISSIONS.REPORT.EXPORT)
  @ApiOperation({ summary: 'Export Excel-compatible UTF-8 CSV (daily | transactions | cashflow)' })
  @ApiQuery({ name: 'type', required: false, enum: ['daily', 'transactions', 'cashflow'] })
  @ApiQuery({ name: 'from', required: false, example: '2026-12-01' })
  @ApiQuery({ name: 'to', required: false, example: '2026-12-11' })
  async exportReport(
    @Res() res: Response,
    @Query('type') type: 'daily' | 'transactions' | 'cashflow' = 'daily',
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const file = await this.reportsService.exportReportCsv(type, from, to);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.content);
  }
}
