import { Injectable, NestInterceptor, ExecutionContext, CallHandler } from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { RequestContext } from '../types/request-context';

@Injectable()
export class ReadAuditInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<{
      method: string;
      url: string;
      ctx?: RequestContext;
    }>();

    return next.handle().pipe(
      tap(() => {
        // Read audit happens on GET requests outside any mutating transaction
        if (req.method === 'GET' && req.ctx) {
          // Asynchronously emit or log read audit event
        }
      }),
    );
  }
}
