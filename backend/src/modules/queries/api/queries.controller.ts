import { Controller, Get, Post, Body, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { QueriesService } from '../application/queries.service';
import { RequirePermission, Ctx } from '../../../common/decorators';
import { ZodValidationPipe, CuidPipe } from '../../../common/pipes';
import { RequestContext } from '../../../common/types/request-context';
import { RaiseQueryInput, RespondToQueryInput } from '@insurance-os/contracts';

@ApiTags('queries')
@Controller('v1')
export class QueriesController {
  constructor(private readonly queries: QueriesService) {}

  @Post('cases/:caseId/queries')
  @RequirePermission('query:raise')
  raise(
    @Param('caseId', CuidPipe) caseId: string,
    @Body(new ZodValidationPipe(RaiseQueryInput)) dto: RaiseQueryInput,
    @Ctx() ctx: RequestContext,
  ) {
    return this.queries.raise(caseId, dto, ctx);
  }

  @Get('cases/:caseId/queries')
  @RequirePermission('query:read')
  list(@Param('caseId', CuidPipe) caseId: string, @Ctx() ctx: RequestContext) {
    return this.queries.listForCase(caseId, ctx);
  }

  @Post('queries/:id/responses')
  @RequirePermission('query:respond')
  respond(
    @Param('id', CuidPipe) id: string,
    @Body(new ZodValidationPipe(RespondToQueryInput)) dto: RespondToQueryInput,
    @Ctx() ctx: RequestContext,
  ) {
    return this.queries.respond(id, dto, ctx);
  }

  @Post('queries/:id/close')
  @RequirePermission('query:raise')
  close(@Param('id', CuidPipe) id: string, @Ctx() ctx: RequestContext) {
    return this.queries.close(id, ctx);
  }
}
