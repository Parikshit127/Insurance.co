import { Module } from '@nestjs/common';
import { CasesModule } from '../cases/cases.module';
import { EligibilityController } from './api/eligibility.controller';
import { EligibilityService } from './application/eligibility.service';
import { EligibilityRepository } from './infrastructure/eligibility.repository';

@Module({
  imports: [CasesModule],
  controllers: [EligibilityController],
  providers: [EligibilityService, EligibilityRepository],
  exports: [EligibilityService],
})
export class EligibilityModule {}
