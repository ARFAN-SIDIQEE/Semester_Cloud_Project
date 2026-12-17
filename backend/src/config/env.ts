import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

const runtimeJwtSecret = crypto.randomBytes(32).toString('hex');

export interface AppConfig {
  port: number;
  nodeEnv: string;
  appUrl: string;
  corsOrigins: string[];
  mongodbUri: string;
  jwtSecret: string;
  jwtSecretConfigured: boolean;
  jwtExpiresIn: string;
  adminEmail: string;
  adminPassword: string;
  adminName: string;
  aws: {
    region: string;
    bucket: string;
    accessKeyId: string;
    secretAccessKey: string;
    signedUrlTtlSeconds: number;
    isConfigured: boolean;
    missingVars: string[];
  };
  upload: {
    maxFileSizeMb: number;
    maxFileSizeBytes: number;
  };
  display: {
    defaultPollingIntervalMs: number;
    minPollingIntervalMs: number;
    maxPollingIntervalMs: number;
  };
  appVersion: string;
}

const JWT_TIMESPAN_REGEX =
  /^(\d+|\d+(?:\.\d+)?\s*(?:ms|s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?|d|days?|w|weeks?|y|yrs?|years?))$/i;

function resolveJwtExpiresIn(rawValue?: string): string {
  const trimmed = (rawValue || '').trim();
  if (!trimmed) return '8h';
  if (JWT_TIMESPAN_REGEX.test(trimmed)) return trimmed;
  console.warn('[Config] Invalid JWT_EXPIRES_IN format detected; falling back to default 8h.');
  return '8h';
}

export function loadConfig(): AppConfig {
  const maxFileSizeMb = Math.max(1, Math.min(25, Number(process.env.MAX_MENU_FILE_SIZE_MB) || 10));
  const defaultPollingIntervalMs = Math.max(
    3000,
    Math.min(60000, Number(process.env.DEFAULT_POLLING_INTERVAL_MS) || 5000),
  );

  const awsBucket = (process.env.AWS_S3_BUCKET || '').trim().replace(/^AWS_S3_BUCKET=/i, '').trim();
  const awsRegion = (process.env.AWS_REGION || '').trim().replace(/^AWS_REGION=/i, '').trim();
  const awsAccessKeyId = (process.env.AWS_ACCESS_KEY_ID || '')
    .trim()
    .replace(/^AWS_ACCESS_KEY_ID=/i, '')
    .trim();
  const awsSecretAccessKey = (process.env.AWS_SECRET_ACCESS_KEY || '')
    .trim()
    .replace(/^AWS_SECRET_ACCESS_KEY=/i, '')
    .trim();

  const missingAwsVars: string[] = [];
  if (!awsAccessKeyId) missingAwsVars.push('AWS_ACCESS_KEY_ID');
  if (!awsSecretAccessKey) missingAwsVars.push('AWS_SECRET_ACCESS_KEY');
  if (!awsRegion) missingAwsVars.push('AWS_REGION');
  if (!awsBucket) missingAwsVars.push('AWS_S3_BUCKET');

  const rawJwtSecret = (process.env.JWT_SECRET || '').trim();

  const corsOriginEnv = (process.env.CORS_ORIGIN || '').trim();
  const appUrl = (process.env.APP_URL || 'http://localhost:3000').trim();
  const corsOrigins = corsOriginEnv
    ? corsOriginEnv.split(',').map((o) => o.trim()).filter(Boolean)
    : [appUrl, 'http://localhost:3000'];

  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  const defaultAppPort = Number(process.env.DEFAULT_APP_PORT) || 3000;
  const resolvedPort =
    Number(process.env.APP_PORT) ||
    (envPort && envPort !== nginxPort ? envPort : defaultAppPort);

  const rawMongoUri = (process.env.MONGODB_URI || '').trim().replace(/^MONGODB_URI=/i, '').trim();

  return {
    port: resolvedPort,
    nodeEnv: process.env.NODE_ENV || 'development',
    appUrl,
    corsOrigins,
    mongodbUri: rawMongoUri,
    jwtSecret: rawJwtSecret || runtimeJwtSecret,
    jwtSecretConfigured: Boolean(rawJwtSecret),
    jwtExpiresIn: resolveJwtExpiresIn(process.env.JWT_EXPIRES_IN),
    adminEmail: (process.env.ADMIN_EMAIL || '')
      .trim()
      .replace(/^ADMIN_EMAIL=/i, '')
      .trim()
      .toLowerCase(),
    adminPassword: (process.env.MENUCLOUD_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD || '')
      .trim()
      .replace(/^(MENUCLOUD_)?ADMIN_PASSWORD=/i, '')
      .trim(),
    adminName: (process.env.ADMIN_NAME || 'Platform Administrator').trim(),
    aws: {
      region: awsRegion || 'us-east-1',
      bucket: awsBucket,
      accessKeyId: awsAccessKeyId,
      secretAccessKey: awsSecretAccessKey,
      signedUrlTtlSeconds: Math.max(60, Number(process.env.AWS_S3_SIGNED_URL_TTL) || 3600),
      isConfigured: missingAwsVars.length === 0,
      missingVars: missingAwsVars,
    },
    upload: {
      maxFileSizeMb,
      maxFileSizeBytes: maxFileSizeMb * 1024 * 1024,
    },
    display: {
      defaultPollingIntervalMs,
      minPollingIntervalMs: 3000,
      maxPollingIntervalMs: 60000,
    },
    appVersion: '1.0.0',
  };
}

export const appConfig = loadConfig();
