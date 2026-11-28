import { ExceptionFilter, Catch, ArgumentsHost, HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';

@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  catch(exception: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Database error';

    switch (exception.code) {
      case 'P2002':
        status = HttpStatus.CONFLICT;
        message = 'A unique constraint was violated';
        break;
      case 'P2025':
        status = HttpStatus.NOT_FOUND;
        message = 'Record to operate on does not exist';
        break;
      case 'P2003':
        status = HttpStatus.BAD_REQUEST;
        message = 'Foreign key constraint failed';
        break;
      default:
        message = `Database error: ${exception.code}`;
    }

    const payload = {
      type: 'https://api.insurance.co/errors/database-error',
      title: 'PrismaDatabaseError',
      status,
      detail: message,
      instance: request.url,
      code: exception.code,
      meta: exception.meta,
      timestamp: new Date().toISOString(),
      traceId: request.ctx?.traceId,
    };

    if (typeof response.status === 'function') {
      response.status(status).send(payload);
    } else {
      response.code(status).send(payload);
    }
  }
}
