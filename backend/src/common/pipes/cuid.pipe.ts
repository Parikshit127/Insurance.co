import { PipeTransform, Injectable, BadRequestException } from '@nestjs/common';

@Injectable()
export class CuidPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!value || typeof value !== 'string') {
      throw new BadRequestException('Invalid CUID identifier');
    }
    return value;
  }
}
