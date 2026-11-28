import { Controller, Get, Post, Body, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DischargeService } from '../application/discharge.service';
import { RequirePermission, Idempotent, Ctx } from '../../../common/decorators';
import { ZodValidationPipe, CuidPipe } from '../../../common/pipes';
import { RequestContext } from '../../../common/types/request-context';
import { ClaimRequestInput, RecordFinalAuthorisationInput } from '@insurance-os/contracts';

@ApiTags('discharge')
@Controller('v1/cases/:caseId/discharge')
export class DischargeController {
  constructor(private readonly discharge: DischargeService) {}

  @Get()
  @RequirePermission('case:read')
  view(@Param('caseId', CuidPipe) caseId: string, @Ctx() ctx: RequestContext) {
    return this.discharge.view(caseId, ctx);
  }

  @Post('papers')
  @RequirePermission('claim:request')
  @Idempotent()
  receivePapers(
    @Param('caseId', CuidPipe) caseId: string,
    @Body(new ZodValidationPipe(ClaimRequestInput)) dto: ClaimRequestInput,
    @Ctx() ctx: RequestContext,
  ) {
    return this.discharge.receivePapers(caseId, dto, ctx);
  }

  @Post('final-authorisation')
  @RequirePermission('claim:process')
  @Idempotent()
  recordFinalAuthorisation(
    @Param('caseId', CuidPipe) caseId: string,
    @Body(new ZodValidationPipe(RecordFinalAuthorisationInput)) dto: RecordFinalAuthorisationInput,
    @Ctx() ctx: RequestContext,
  ) {
    return this.discharge.recordFinalAuthorisation(caseId, dto, ctx);
  }
}
