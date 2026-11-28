import { Module } from '@nestjs/common';
import { CasesModule } from '../cases/cases.module';
import { QueriesController } from './api/queries.controller';
import { QueriesService } from './application/queries.service';
import { QueriesRepository } from './infrastructure/queries.repository';

@Module({
  imports: [CasesModule],
  controllers: [QueriesController],
  providers: [QueriesService, QueriesRepository],
  exports: [QueriesService],
})
export class QueriesModule {}
