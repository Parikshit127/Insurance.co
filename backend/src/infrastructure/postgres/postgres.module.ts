import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { RlsContext } from './rls-context';
import { NumberingService } from './numbering.service';

@Global()
@Module({
  providers: [PrismaService, RlsContext, NumberingService],
  exports: [PrismaService, RlsContext, NumberingService],
})
export class PostgresModule {}
