import { Global, Module } from '@nestjs/common';
import { RedisService } from './redis.service';
import { LockService } from './lock.service';
import { IdempotencyStore } from './idempotency.store';

@Global()
@Module({
  providers: [RedisService, LockService, IdempotencyStore],
  exports: [RedisService, LockService, IdempotencyStore],
})
export class RedisModule {}
