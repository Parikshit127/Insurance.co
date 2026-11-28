import { Controller, Post, Body, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ClaimsService } from '../application/claims.service';
import { RequirePermission, Idempotent, Ctx } from '../../../common/decorators';
import { ZodValidationPipe, CuidPipe } from '../../../common/pipes';
import { RequestContext } from '../../../common/types/request-context';
import { ClaimRequestInput } from '@insurance-os/contracts';

@ApiTags('claims')
@Controller('v1/cases/:caseId/claim-request')
export class ClaimsController {
  constructor(private readonly claims: ClaimsService) {}

  @Post()
  @RequirePermission('claim:request')
  @Idempotent()
  request(
    @Param('caseId', CuidPipe) caseId: string,
    @Body(new ZodValidationPipe(ClaimRequestInput)) dto: ClaimRequestInput,
    @Ctx() ctx: RequestContext,
  ) {
    return this.claims.requestFromHospital(caseId, dto, ctx);
  }
}
