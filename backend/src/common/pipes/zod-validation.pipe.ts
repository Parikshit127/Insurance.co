import { PipeTransform, ArgumentMetadata, Injectable, BadRequestException } from '@nestjs/common';
import { ZodSchema, ZodError } from 'zod';
import { ValidationError } from '../errors/domain.error';

@Injectable()
export class ZodValidationPipe implements PipeTransform {
  constructor(private schema: ZodSchema) {
    // A missing schema used to mean "accept anything". It happens for real when
    // the contracts package is stale and an import resolves to undefined — the
    // request body then reached the service unvalidated. Refuse to start instead.
    if (!schema) throw new Error('ZodValidationPipe constructed without a schema — is @insurance-os/contracts built?');
  }

  transform(value: unknown, _metadata: ArgumentMetadata) {

    try {
      return this.schema.parse(value);
    } catch (error) {
      if (error instanceof ZodError) {
        throw new ValidationError('INVALID_REQUEST_PAYLOAD', {
          errors: error.errors.map((e) => ({
            path: e.path.join('.'),
            message: e.message,
            code: e.code,
          })),
        });
      }
      throw new BadRequestException('Validation failed');
    }
  }
}
