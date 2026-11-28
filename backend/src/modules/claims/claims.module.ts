import { Module } from '@nestjs/common';
import { CasesModule } from '../cases/cases.module';
import { ClaimsController } from './api/claims.controller';
import { ClaimsService } from './application/claims.service';
import { ClaimsRepository } from './infrastructure/claims.repository';

@Module({
  imports: [CasesModule],
  controllers: [ClaimsController],
  providers: [ClaimsService, ClaimsRepository],
  exports: [ClaimsService],
})
export class ClaimsModule {}
