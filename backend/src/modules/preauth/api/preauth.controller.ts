import { Controller, Get, Post, Body, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PreauthService } from '../application/preauth.service';
import { RequirePermission, Idempotent, Ctx } from '../../../common/decorators';
import { ZodValidationPipe, CuidPipe } from '../../../common/pipes';
import { RequestContext } from '../../../common/types/request-context';
import { SubmitPreAuthInput } from '@insurance-os/contracts';

@ApiTags('preauth')
@Controller('v1/cases/:caseId/preauth')
export class PreauthController {
  constructor(private readonly preauth: PreauthService) {}

  @Post()
  @RequirePermission('preauth:submit')
  @Idempotent()
  submit(
    @Param('caseId', CuidPipe) caseId: string,
    @Body(new ZodValidationPipe(SubmitPreAuthInput)) dto: SubmitPreAuthInput,
    @Ctx() ctx: RequestContext,
  ) {
    return this.preauth.submit(caseId, dto, ctx);
  }

  @Get()
  @RequirePermission('preauth:read')
  list(@Param('caseId', CuidPipe) caseId: string, @Ctx() ctx: RequestContext) {
    return this.preauth.list(caseId, ctx);
  }
}
