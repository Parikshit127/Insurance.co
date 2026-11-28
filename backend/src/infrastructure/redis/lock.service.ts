import { Injectable } from '@nestjs/common';
import { RedisService } from './redis.service';

@Injectable()
export class LockService {
  constructor(private readonly redis: RedisService) {}

  async acquire(key: string, ttlSeconds = 10): Promise<string | null> {
    const lockId = crypto.randomUUID();
    const client = this.redis.getClient();
    const result = await client.set(`lock:${key}`, lockId, 'EX', ttlSeconds, 'NX');
    return result === 'OK' ? lockId : null;
  }

  async release(key: string, lockId: string): Promise<boolean> {
    const client = this.redis.getClient();
    const script = `
      if redis.call("get", KEYS[1]) == ARGV[1] then
        return redis.call("del", KEYS[1])
      else
        return 0
      end
    `;
    const res = await client.eval(script, 1, `lock:${key}`, lockId);
    return res === 1;
  }
}
