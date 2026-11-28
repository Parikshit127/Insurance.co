import { Controller, Get, Post, Body, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PaymentsService } from '../application/payments.service';
import { RequirePermission, Idempotent, Ctx } from '../../../common/decorators';
import { ZodValidationPipe, CuidPipe } from '../../../common/pipes';
import { RequestContext } from '../../../common/types/request-context';
import { RecordPaymentInput } from '@insurance-os/contracts';

@ApiTags('payments')
@Controller('v1/cases/:caseId/payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get()
  @RequirePermission('case:read')
  list(@Param('caseId', CuidPipe) caseId: string, @Ctx() ctx: RequestContext) {
    return this.payments.listForCase(caseId, ctx);
  }

  @Post()
  @RequirePermission('claim:process')
  @Idempotent()
  record(
    @Param('caseId', CuidPipe) caseId: string,
    @Body(new ZodValidationPipe(RecordPaymentInput)) dto: RecordPaymentInput,
    @Ctx() ctx: RequestContext,
  ) {
    return this.payments.record(caseId, dto, ctx);
  }
}
