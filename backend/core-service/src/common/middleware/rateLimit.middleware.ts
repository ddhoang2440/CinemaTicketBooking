import rateLimit from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';
import { env } from '../../config/env.js';
import { redisClient } from '../utils/redis.util.js';

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10, // Giới hạn 10 request / 15 phút
  standardHeaders: true,
  legacyHeaders: false,
  ...(env.NODE_ENV === 'test'
    ? {}
    : {
        store: new RedisStore({
          prefix: 'cinema:core:auth:',
          sendCommand: (...args: string[]) => redisClient.call(...args),
        }),
      }),
  message: {
    error: { code: 'TOO_MANY_REQUESTS', message: 'Quá nhiều yêu cầu. Vui lòng thử lại sau.' },
  },
});
