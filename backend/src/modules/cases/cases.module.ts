import { Module } from '@nestjs/common';
import { CasesController } from './api/cases.controller';
import { IntakeController } from './api/intake.controller';
import { CasesService } from './application/cases.service';
import { CasesRepository } from './infrastructure/cases.repository';

@Module({
  controllers: [CasesController, IntakeController],
  providers: [CasesService, CasesRepository],
  exports: [CasesService, CasesRepository],
})
export class CasesModule {}
