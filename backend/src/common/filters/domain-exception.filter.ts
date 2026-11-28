import { ExceptionFilter, Catch, ArgumentsHost, HttpStatus } from '@nestjs/common';
import { DomainError, NotFoundError, ConflictError, ForbiddenError, UnauthorizedError, ValidationError, InvalidTransitionError } from '../errors/domain.error';

@Catch(DomainError)
export class DomainExceptionFilter implements ExceptionFilter {
  catch(exception: DomainError, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;

    if (exception instanceof NotFoundError) {
      status = HttpStatus.NOT_FOUND;
    } else if (exception instanceof ConflictError || exception instanceof InvalidTransitionError) {
      status = HttpStatus.CONFLICT;
    } else if (exception instanceof ForbiddenError) {
      status = HttpStatus.FORBIDDEN;
    } else if (exception instanceof UnauthorizedError) {
      status = HttpStatus.UNAUTHORIZED;
    } else if (exception instanceof ValidationError) {
      status = HttpStatus.BAD_REQUEST;
    }

    const payload = {
      type: `https://api.insurance.co/errors/${exception.code.toLowerCase()}`,
      title: exception.name,
      status,
      detail: exception.message,
      instance: request.url,
      code: exception.code,
      details: exception.details,
      timestamp: new Date().toISOString(),
      traceId: request.ctx?.traceId || request.headers?.['x-trace-id'],
    };

    if (typeof response.status === 'function') {
      response.status(status).send(payload);
    } else {
      // Fastify adapter compatibility
      response.code(status).send(payload);
    }
  }
}
