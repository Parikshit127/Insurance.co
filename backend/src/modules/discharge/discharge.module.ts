import { Module } from '@nestjs/common';
import { CasesModule } from '../cases/cases.module';
import { DischargeController } from './api/discharge.controller';
import { DischargeService } from './application/discharge.service';
import { DischargeRepository } from './infrastructure/discharge.repository';

@Module({
  imports: [CasesModule],
  controllers: [DischargeController],
  providers: [DischargeService, DischargeRepository],
  exports: [DischargeService],
})
export class DischargeModule {}
