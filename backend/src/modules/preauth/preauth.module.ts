import { Module } from '@nestjs/common';
import { CasesModule } from '../cases/cases.module';
import { PatientsModule } from '../patients/patients.module';
import { PreauthController, PreauthRequestController } from './api/preauth.controller';
import { PreauthService } from './application/preauth.service';
import { PreauthRepository } from './infrastructure/preauth.repository';

@Module({
  imports: [CasesModule, PatientsModule],
  controllers: [PreauthController, PreauthRequestController],
  providers: [PreauthService, PreauthRepository],
  exports: [PreauthService],
})
export class PreauthModule {}
