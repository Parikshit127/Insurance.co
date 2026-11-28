import { Injectable } from '@nestjs/common';
import { RedisService } from './redis.service';

@Injectable()
export class IdempotencyStore {
  constructor(private readonly redis: RedisService) {}

  async get(key: string): Promise<unknown | null> {
    const client = this.redis.getClient();
    const data = await client.get(`idempotency:${key}`);
    return data ? JSON.parse(data) : null;
  }

  async set(key: string, value: unknown, ttlSeconds = 86400): Promise<void> {
    const client = this.redis.getClient();
    await client.set(`idempotency:${key}`, JSON.stringify(value), 'EX', ttlSeconds);
  }
}
