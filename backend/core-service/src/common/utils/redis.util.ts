import { getRedisClient } from '../../config/redis.js';
import type { RedisReply } from 'rate-limit-redis';

let connection: Promise<void> | undefined;

function toRedisReply(value: unknown): RedisReply {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }

  if (Array.isArray(value)) {
    const values: (string | number | boolean)[] = [];
    for (const item of value) {
      if (typeof item !== 'string' && typeof item !== 'number' && typeof item !== 'boolean') {
        throw new Error('Redis returned an unsupported rate-limit response');
      }
      values.push(item);
    }
    return values;
  }

  throw new Error('Redis returned an unsupported rate-limit response');
}

export const redisClient = {
  async call(...args: string[]): Promise<RedisReply> {
    const client = getRedisClient();
    if (!client.isOpen && !connection) {
      connection = client
        .connect()
        .then(() => undefined)
        .finally(() => {
          connection = undefined;
        });
    }

    if (connection) {
      await connection;
    }

    return toRedisReply(await client.sendCommand(args));
  },
};
