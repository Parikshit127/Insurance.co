import { Controller, Get, Post, Body } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CasesService } from '../application/cases.service';
import { RequirePermission, Idempotent, Ctx } from '../../../common/decorators';
import { ZodValidationPipe } from '../../../common/pipes';
import { RequestContext } from '../../../common/types/request-context';
import { CreateIntakeInput } from '@insurance-os/contracts';

@ApiTags('intake')
@Controller('v1')
export class IntakeController {
  constructor(private readonly cases: CasesService) {}

  @Post('intake')
  @RequirePermission('intake:create')
  @Idempotent()
  create(
    @Body(new ZodValidationPipe(CreateIntakeInput)) dto: CreateIntakeInput,
    @Ctx() ctx: RequestContext,
  ) {
    return this.cases.intake(dto, ctx);
  }

  @Get('payers')
  @RequirePermission('case:read')
  payers(@Ctx() ctx: RequestContext) {
    return this.cases.listPayers(ctx);
  }
}
