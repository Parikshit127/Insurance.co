import { Module } from '@nestjs/common';
import { CasesModule } from '../cases/cases.module';
import { PreauthController } from './api/preauth.controller';
import { PreauthService } from './application/preauth.service';
import { PreauthRepository } from './infrastructure/preauth.repository';

@Module({
  imports: [CasesModule],
  controllers: [PreauthController],
  providers: [PreauthService, PreauthRepository],
  exports: [PreauthService],
})
export class PreauthModule {}
