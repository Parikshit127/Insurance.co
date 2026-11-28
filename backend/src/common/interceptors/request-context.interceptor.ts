import { Injectable, NestInterceptor, ExecutionContext, CallHandler } from '@nestjs/common';
import { Observable } from 'rxjs';

/**
 * The request context is built by AuthGuard from a verified token and the
 * database — nowhere else. This interceptor used to fabricate a wildcard
 * context from `x-role` / `x-facility-id` headers when none existed, which
 * handed full access to any route marked @Public(). It is kept as the
 * outermost pipeline slot (ARCHITECTURE.md §3.5) but builds nothing.
 */
@Injectable()
export class RequestContextInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle();
  }
}
