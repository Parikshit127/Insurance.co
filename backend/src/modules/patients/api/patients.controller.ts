import { Controller, Get, Post, Body, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PatientsService } from '../application/patients.service';
import { RequirePermission, Idempotent, Ctx } from '../../../common/decorators';
import { ZodValidationPipe, CuidPipe } from '../../../common/pipes';
import { RequestContext } from '../../../common/types/request-context';
import { RegisterPatientInput, ListPatientsQuery, OpenClaimCaseInput } from '@insurance-os/contracts';

@ApiTags('patients')
@Controller('v1/patients')
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}

  @Post()
  @RequirePermission('patient:create')
  @Idempotent()
  register(
    @Body(new ZodValidationPipe(RegisterPatientInput)) dto: RegisterPatientInput,
    @Ctx() ctx: RequestContext,
  ) {
    return this.patients.register(dto, ctx);
  }

  @Get()
  @RequirePermission('patient:read')
  list(@Query(new ZodValidationPipe(ListPatientsQuery)) q: ListPatientsQuery, @Ctx() ctx: RequestContext) {
    return this.patients.list(q.search, ctx);
  }

  @Post(':id/claim-cases')
  @RequirePermission('claim:request')
  @Idempotent()
  openClaimCase(
    @Param('id', CuidPipe) id: string,
    @Body(new ZodValidationPipe(OpenClaimCaseInput)) dto: OpenClaimCaseInput,
    @Ctx() ctx: RequestContext,
  ) {
    return this.patients.openClaimCase(id, dto, ctx);
  }

  @Get(':id')
  @RequirePermission('patient:read')
  profile(@Param('id', CuidPipe) id: string, @Ctx() ctx: RequestContext) {
    return this.patients.profile(id, ctx);
  }
}
