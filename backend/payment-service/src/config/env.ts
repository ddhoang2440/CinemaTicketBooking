import 'dotenv/config';
import { z } from 'zod';
import type { DatabaseSchemaName, ServiceName } from '@cinema/shared-types';

const DEV_JWT_SECRET = 'replace_with_at_least_32_byte_random_secret_placeholder';
const DEV_SERVICE_JWT_SECRET = 'replace_with_at_least_32_byte_internal_service_secret';
const DEV_PAYMENT_WEBHOOK_SECRET = 'dev_payment_webhook_secret_placeholder_32';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4002),
  SERVICE_NAME: z
    .enum(['core-service', 'payment-service', 'notification-service'])
    .default('payment-service'),
  DB_SCHEMA: z
    .enum(['core', 'payment', 'notification'])
    .default('payment'),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://cinema_user:cinema_dev_password_placeholder@localhost:5432/cinema'),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  WEB_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  CORE_SERVICE_URL: z.string().min(1).default('http://localhost:4001'),
  PAYMENT_SERVICE_URL: z.string().min(1).default('http://localhost:4002'),
  NOTIFICATION_SERVICE_URL: z.string().min(1).default('http://localhost:4003'),
  JWT_SECRET: z
    .string()
    .min(32)
    .default(DEV_JWT_SECRET),
  JWT_ISSUER: z.string().min(1).default('cinema-api'),
  JWT_AUDIENCE: z.string().min(1).default('cinema-web'),
  SERVICE_JWT_SECRET: z
    .string()
    .min(32)
    .default(DEV_SERVICE_JWT_SECRET),
  SERVICE_JWT_ISSUER: z.string().min(1).default('cinema-internal'),
  PAYMENT_WEBHOOK_SECRET: z
    .string()
    .min(16)
    .default(DEV_PAYMENT_WEBHOOK_SECRET),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  SEAT_HOLD_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  MAX_BOOKING_SEATS: z.coerce.number().int().positive().default(8),
  CANCELLATION_CUTOFF_MINUTES: z.coerce.number().int().positive().default(120),
  CHECKIN_EARLY_MINUTES: z.coerce.number().int().nonnegative().default(30),
  CHECKIN_LATE_MINUTES: z.coerce.number().int().nonnegative().default(30),
  SHOWTIME_BUFFER_MINUTES: z.coerce.number().int().nonnegative().default(15),
}).superRefine((val, ctx) => {
  if (val.NODE_ENV !== 'production') return;
  if (val.JWT_SECRET === DEV_JWT_SECRET) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['JWT_SECRET'],
      message: 'JWT_SECRET must be explicitly configured in production',
    });
  }
  if (val.SERVICE_JWT_SECRET === DEV_SERVICE_JWT_SECRET) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['SERVICE_JWT_SECRET'],
      message: 'SERVICE_JWT_SECRET must be explicitly configured in production',
    });
  }
  if (val.PAYMENT_WEBHOOK_SECRET === DEV_PAYMENT_WEBHOOK_SECRET) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['PAYMENT_WEBHOOK_SECRET'],
      message: 'PAYMENT_WEBHOOK_SECRET must be explicitly configured in production',
    });
  }
});

export type ServiceEnv = z.infer<typeof envSchema> & {
  SERVICE_NAME: ServiceName;
  DB_SCHEMA: DatabaseSchemaName;
};

export function parseEnv(input: NodeJS.ProcessEnv = process.env): ServiceEnv {
  return envSchema.parse(input);
}

export const env: ServiceEnv = parseEnv(process.env);
