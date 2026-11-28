import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { RequestContext } from '../types/request-context';

/** @Ctx() — inject the typed RequestContext from the request */
export const Ctx = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): RequestContext => {
    const req = ctx.switchToHttp().getRequest<{ ctx: RequestContext }>();
    return req.ctx;
  },
);
