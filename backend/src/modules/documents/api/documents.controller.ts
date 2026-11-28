import { Controller, Get, Post, Body, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DocumentsService } from '../application/documents.service';
import { RequirePermission, Ctx } from '../../../common/decorators';
import { ZodValidationPipe, CuidPipe } from '../../../common/pipes';
import { RequestContext } from '../../../common/types/request-context';
import { RequestPresignInput } from '@insurance-os/contracts';

@ApiTags('documents')
@Controller('v1')
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Post('documents/presign')
  @RequirePermission('document:upload')
  presign(
    @Body(new ZodValidationPipe(RequestPresignInput)) dto: RequestPresignInput,
    @Ctx() ctx: RequestContext,
  ) {
    return this.documents.presign(dto, ctx);
  }

  @Post('documents/:id/complete')
  @RequirePermission('document:upload')
  complete(@Param('id', CuidPipe) id: string, @Ctx() ctx: RequestContext) {
    return this.documents.complete(id, ctx);
  }

  @Get('documents/:id/url')
  @RequirePermission('document:read')
  url(@Param('id', CuidPipe) id: string, @Ctx() ctx: RequestContext) {
    return this.documents.viewUrl(id, ctx);
  }

  @Get('cases/:caseId/documents')
  @RequirePermission('document:read')
  list(@Param('caseId', CuidPipe) caseId: string, @Ctx() ctx: RequestContext) {
    return this.documents.listForCase(caseId, ctx);
  }
}
