import { Controller, Get, Post, Body, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ClaimsService } from '../application/claims.service';
import { RequirePermission, Idempotent, Ctx } from '../../../common/decorators';
import { ZodValidationPipe, CuidPipe } from '../../../common/pipes';
import { RequestContext } from '../../../common/types/request-context';
import { MarkClaimSubmittedInput, RecordClaimDecisionInput } from '@insurance-os/contracts';

@ApiTags('claims')
@Controller('v1/cases/:caseId/claim')
export class ClaimsController {
  constructor(private readonly claims: ClaimsService) {}

  @Get()
  @RequirePermission('case:read')
  async view(@Param('caseId', CuidPipe) caseId: string, @Ctx() ctx: RequestContext) {
    // Wrapped, because "no claim yet" is a normal answer and a bare null is not valid JSON to every client.
    return { claim: await this.claims.view(caseId, ctx) };
  }

  @Post('mark-submitted')
  @RequirePermission('claim:process')
  @Idempotent()
  markSubmitted(
    @Param('caseId', CuidPipe) caseId: string,
    @Body(new ZodValidationPipe(MarkClaimSubmittedInput)) dto: MarkClaimSubmittedInput,
    @Ctx() ctx: RequestContext,
  ) {
    return this.claims.markSubmitted(caseId, dto, ctx);
  }

  @Post('decision')
  @RequirePermission('claim:process')
  @Idempotent()
  recordDecision(
    @Param('caseId', CuidPipe) caseId: string,
    @Body(new ZodValidationPipe(RecordClaimDecisionInput)) dto: RecordClaimDecisionInput,
    @Ctx() ctx: RequestContext,
  ) {
    return this.claims.recordDecision(caseId, dto, ctx);
  }
}
