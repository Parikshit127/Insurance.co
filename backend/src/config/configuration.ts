import { z } from 'zod';

export const ConfigSchema = z.object({
  DATABASE_URL: z.string().default('postgresql://insurance_os_app:changeme@localhost:5433/insurance_os'),
  REDIS_URL: z.string().default('redis://localhost:6380'),
  PORT: z.coerce.number().default(3000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  JWT_SECRET: z.string().min(16).default('dev-only-insecure-secret-change-me-32chars-min'),
  S3_ENDPOINT: z.string().default('http://localhost:9000'),
  // The address a browser (or a phone on the same network) reaches storage at,
  // when it differs from the one the API uses. Presigned URLs are signed for it.
  S3_PUBLIC_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('ap-south-1'),
  S3_BUCKET_DOCS: z.string().default('insurance-os-docs'),
  S3_ACCESS_KEY_ID: z.string().default('minioadmin'),
  S3_SECRET_ACCESS_KEY: z.string().default('minioadmin'),
  // 'noop' accepts every file unscanned and is refused in production.
  DOCUMENT_SCANNER: z.enum(['noop']).default('noop'),
});

export type Config = z.infer<typeof ConfigSchema>;

export const configuration = (): Config => {
  return ConfigSchema.parse(process.env);
};
