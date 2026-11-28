import { Controller, Get, Post, Body, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CasesService } from '../application/cases.service';
import { RequirePermission, Idempotent, Ctx } from '../../../common/decorators';
import { ZodValidationPipe, CuidPipe } from '../../../common/pipes';
import { RequestContext } from '../../../common/types/request-context';
import {
  CreateCaseInput,
  TransitionCaseInput,
  ListCasesQuery,
} from '@insurance-os/contracts';

@ApiTags('cases')
@Controller('v1/cases')
export class CasesController {
  constructor(private readonly cases: CasesService) {}

  @Post()
  @RequirePermission('case:create')
  @Idempotent()
  create(
    @Body(new ZodValidationPipe(CreateCaseInput)) dto: CreateCaseInput,
    @Ctx() ctx: RequestContext,
  ) {
    return this.cases.create(dto, ctx);
  }

  @Get('summary')
  @RequirePermission('case:read')
  summary(@Ctx() ctx: RequestContext) {
    return this.cases.summary(ctx);
  }

  @Get('work-queue')
  @RequirePermission('case:read')
  workQueue(@Ctx() ctx: RequestContext) {
    return this.cases.workQueue(ctx);
  }

  @Get()
  @RequirePermission('case:read')
  list(
    @Query(new ZodValidationPipe(ListCasesQuery)) q: ListCasesQuery,
    @Ctx() ctx: RequestContext,
  ) {
    return this.cases.list(q, ctx);
  }

  @Get(':id')
  @RequirePermission('case:read')
  get(@Param('id', CuidPipe) id: string, @Ctx() ctx: RequestContext) {
    return this.cases.getDetail(id, ctx);
  }

  @Get(':id/timeline')
  @RequirePermission('case:read')
  timeline(@Param('id', CuidPipe) id: string, @Ctx() ctx: RequestContext) {
    return this.cases.timeline(id, ctx);
  }

  @Post(':id/transition')
  @RequirePermission('case:transition')
  @Idempotent()
  transition(
    @Param('id', CuidPipe) id: string,
    @Body(new ZodValidationPipe(TransitionCaseInput)) dto: TransitionCaseInput,
    @Ctx() ctx: RequestContext,
  ) {
    return this.cases.transition(id, dto, ctx);
  }
}
