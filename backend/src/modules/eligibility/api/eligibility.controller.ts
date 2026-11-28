import { Controller, Get, Post, Body, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { EligibilityService } from '../application/eligibility.service';
import { RequirePermission, Ctx } from '../../../common/decorators';
import { ZodValidationPipe, CuidPipe } from '../../../common/pipes';
import { RequestContext } from '../../../common/types/request-context';
import { RecordEligibilityCheckInput } from '@insurance-os/contracts';

@ApiTags('eligibility')
@Controller('v1/cases/:caseId/eligibility-checks')
export class EligibilityController {
  constructor(private readonly eligibility: EligibilityService) {}

  @Post()
  @RequirePermission('eligibility:create')
  record(
    @Param('caseId', CuidPipe) caseId: string,
    @Body(new ZodValidationPipe(RecordEligibilityCheckInput)) dto: RecordEligibilityCheckInput,
    @Ctx() ctx: RequestContext,
  ) {
    return this.eligibility.record(caseId, dto, ctx);
  }

  @Get()
  @RequirePermission('eligibility:read')
  list(@Param('caseId', CuidPipe) caseId: string, @Ctx() ctx: RequestContext) {
    return this.eligibility.list(caseId, ctx);
  }
}
