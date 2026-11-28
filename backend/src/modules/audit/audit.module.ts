import { Global, Module } from '@nestjs/common';
import { AuditService } from './application/audit.service';

// Global: audit is infrastructure-like and any module may inject it directly.
@Global()
@Module({
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
