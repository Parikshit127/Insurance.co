import { Module } from '@nestjs/common';
import { CasesModule } from '../cases/cases.module';
import { PatientsController } from './api/patients.controller';
import { PatientsService } from './application/patients.service';
import { PatientsRepository } from './infrastructure/patients.repository';

@Module({
  imports: [CasesModule],
  controllers: [PatientsController],
  providers: [PatientsService, PatientsRepository],
  exports: [PatientsService, PatientsRepository],
})
export class PatientsModule {}
