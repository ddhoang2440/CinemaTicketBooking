import 'dotenv/config';
import { z } from 'zod';
import type { DatabaseSchemaName, ServiceName } from '@cinema/shared-types';

export const DEV_PLACEHOLDER_JWT_SECRET = 'replace_with_at_least_32_byte_random_secret_placeholder';
export const DEV_PLACEHOLDER_SERVICE_JWT_SECRET =
  'replace_with_at_least_32_byte_internal_service_secret';
export const DEV_PLACEHOLDER_QR_SECRET = 'replace_with_at_least_32_byte_qr_token_secret';
export const DEV_PLACEHOLDER_DB_PASSWORD = 'cinema_dev_password_placeholder';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4001),
    SERVICE_NAME: z
      .enum(['core-service', 'payment-service', 'notification-service'])
      .default('core-service'),
    DB_SCHEMA: z.enum(['core', 'payment', 'notification']).default('core'),
    DATABASE_URL: z
      .string()
      .min(1)
      .default(`postgresql://cinema_user:${DEV_PLACEHOLDER_DB_PASSWORD}@localhost:5432/cinema`),
    REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
    WEB_ORIGIN: z.string().url().default('http://localhost:5173'),
    GOOGLE_CLIENT_ID: z.string().trim().min(1).optional().or(z.literal('')),
    CORE_SERVICE_URL: z.string().min(1).default('http://localhost:4001'),
    PAYMENT_SERVICE_URL: z.string().min(1).default('http://localhost:4002'),
    NOTIFICATION_SERVICE_URL: z.string().min(1).default('http://localhost:4003'),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    JWT_ISSUER: z.string().min(1).default('cinema-api'),
    JWT_AUDIENCE: z.string().min(1).default('cinema-web'),
    JWT_SECRET: z
      .string()
      .min(32, 'JWT_SECRET must be at least 32 characters long')
      .default(DEV_PLACEHOLDER_JWT_SECRET),
    REFRESH_COOKIE_NAME: z.string().min(1).default('cinema_refresh'),
    SEAT_HOLD_TTL_SECONDS: z.coerce.number().int().positive().default(300),
    MAX_BOOKING_SEATS: z.coerce.number().int().positive().default(8),
    CANCELLATION_CUTOFF_MINUTES: z.coerce.number().int().positive().default(120),
    CHECKIN_EARLY_MINUTES: z.coerce.number().int().nonnegative().default(30),
    CHECKIN_LATE_MINUTES: z.coerce.number().int().nonnegative().default(30),
    SHOWTIME_BUFFER_MINUTES: z.coerce.number().int().nonnegative().default(15),
    SERVICE_JWT_ISSUER: z.string().min(1).default('cinema-internal'),
    SERVICE_JWT_AUDIENCE: z.string().min(1).default('core-service'),
    SERVICE_JWT_SECRET: z
      .string()
      .min(32, 'SERVICE_JWT_SECRET must be at least 32 characters long')
      .default(DEV_PLACEHOLDER_SERVICE_JWT_SECRET),
    QR_TOKEN_SECRET: z
      .string()
      .min(32, 'QR_TOKEN_SECRET must be at least 32 characters long')
      .default(DEV_PLACEHOLDER_QR_SECRET),
  })
  .superRefine((val, ctx) => {
    if (val.NODE_ENV !== 'production') return;
    if (val.JWT_SECRET === DEV_PLACEHOLDER_JWT_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_SECRET'],
        message: 'JWT_SECRET must be explicitly configured in production',
      });
    }
    if (val.SERVICE_JWT_SECRET === DEV_PLACEHOLDER_SERVICE_JWT_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SERVICE_JWT_SECRET'],
        message: 'SERVICE_JWT_SECRET must be explicitly configured in production',
      });
    }
    if (val.QR_TOKEN_SECRET === DEV_PLACEHOLDER_QR_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['QR_TOKEN_SECRET'],
        message: 'QR_TOKEN_SECRET must be explicitly configured in production',
      });
    }
    if (val.DATABASE_URL.includes(DEV_PLACEHOLDER_DB_PASSWORD)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DATABASE_URL'],
        message: 'DATABASE_URL cannot use placeholder credentials in production',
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
