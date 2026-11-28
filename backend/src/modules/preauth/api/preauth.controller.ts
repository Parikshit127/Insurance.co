import { Controller, Get, Post, Body, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PreauthService } from '../application/preauth.service';
import { RequirePermission, Idempotent, Ctx } from '../../../common/decorators';
import { ZodValidationPipe, CuidPipe } from '../../../common/pipes';
import { RequestContext } from '../../../common/types/request-context';
import {
  SubmitPreAuthInput,
  PreAuthFormInput,
  MarkPreAuthSubmittedInput,
  RecordPreAuthResponseInput,
} from '@insurance-os/contracts';

@ApiTags('preauth')
@Controller('v1/patients/:patientId/preauth-requests')
export class PreauthRequestController {
  constructor(private readonly preauth: PreauthService) {}

  @Post()
  @RequirePermission('preauth:request')
  @Idempotent()
  request(
    @Param('patientId', CuidPipe) patientId: string,
    @Body(new ZodValidationPipe(PreAuthFormInput)) dto: PreAuthFormInput,
    @Ctx() ctx: RequestContext,
  ) {
    return this.preauth.requestFromHospital(patientId, dto, ctx);
  }
}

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

  @Get('detail')
  @RequirePermission('preauth:read')
  detail(@Param('caseId', CuidPipe) caseId: string, @Ctx() ctx: RequestContext) {
    return this.preauth.detail(caseId, ctx);
  }

  @Post(':preAuthId/mark-submitted')
  @RequirePermission('preauth:submit')
  @Idempotent()
  markSubmitted(
    @Param('caseId', CuidPipe) caseId: string,
    @Param('preAuthId', CuidPipe) preAuthId: string,
    @Body(new ZodValidationPipe(MarkPreAuthSubmittedInput)) dto: MarkPreAuthSubmittedInput,
    @Ctx() ctx: RequestContext,
  ) {
    return this.preauth.markSubmitted(caseId, preAuthId, dto, ctx);
  }

  @Post(':preAuthId/response')
  @RequirePermission('preauth:record_response')
  @Idempotent()
  recordResponse(
    @Param('caseId', CuidPipe) caseId: string,
    @Param('preAuthId', CuidPipe) preAuthId: string,
    @Body(new ZodValidationPipe(RecordPreAuthResponseInput)) dto: RecordPreAuthResponseInput,
    @Ctx() ctx: RequestContext,
  ) {
    return this.preauth.recordResponse(caseId, preAuthId, dto, ctx);
  }

  @Get()
  @RequirePermission('preauth:read')
  list(@Param('caseId', CuidPipe) caseId: string, @Ctx() ctx: RequestContext) {
    return this.preauth.list(caseId, ctx);
  }
}
