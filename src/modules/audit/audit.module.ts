import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service';
import { AuditController } from './controllers/v1/audit.controller';

@Global()
@Module({
  controllers: [AuditController],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
