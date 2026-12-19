import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import fs from 'fs';
import path from 'path';
import { appConfig } from '../config/env.ts';
import { resolveSafeSubpath, sanitizeFileName } from '../common/sanitize.ts';
import { AppError } from '../common/response.ts';

export interface StoredObjectResult {
  objectKey: string;
  provider: 'aws-s3' | 'local-fallback';
  retrievalUrl: string;
}

export interface StorageStatusInfo {
  provider: 'aws-s3' | 'local-fallback';
  configured: boolean;
  bucketName: string | null;
  region: string | null;
  connected: boolean;
  status: 'connected' | 'unreachable' | 'not_configured';
  latencyMs: number | null;
  error?: string | null;
}

export interface IStorageService {
  getProviderName(): 'aws-s3' | 'local-fallback';
  getStatus(): Promise<StorageStatusInfo>;
  uploadMenuImage(params: {
    restaurantId: string;
    version: number;
    fileName: string;
    mimeType: 'image/png' | 'image/jpeg';
    buffer: Buffer;
  }): Promise<StoredObjectResult>;
  uploadImage(params: {
    folder: 'backgrounds' | 'items';
    restaurantId: string;
    fileName: string;
    mimeType: 'image/png' | 'image/jpeg';
    buffer: Buffer;
  }): Promise<StoredObjectResult>;
  getRetrievalUrl(objectKey: string): Promise<string>;
  deleteObject(objectKey: string): Promise<void>;
  readLocalObjectStream?(objectKey: string): { fullPath: string; exists: boolean } | null;
}

export class AwsS3StorageService implements IStorageService {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly region: string;
  private readonly signedUrlTtl: number;

  constructor() {
    this.bucket = appConfig.aws.bucket;
    this.region = appConfig.aws.region;
    this.signedUrlTtl = appConfig.aws.signedUrlTtlSeconds;
    this.client = new S3Client({
      region: this.region,
      credentials: {
        accessKeyId: appConfig.aws.accessKeyId,
        secretAccessKey: appConfig.aws.secretAccessKey,
      },
    });
  }

  getProviderName(): 'aws-s3' {
    return 'aws-s3';
  }

  async getStatus(): Promise<StorageStatusInfo> {
    let connected = false;
    let latencyMs: number | null = null;
    let error: string | null = null;
    const started = Date.now();
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      connected = true;
      latencyMs = Date.now() - started;
    } catch (err) {
      connected = false;
      latencyMs = null;
      const awsErr = err as {
        name?: string;
        Code?: string;
        message?: string;
        $metadata?: { httpStatusCode?: number };
      };
      const httpStatus = awsErr?.$metadata?.httpStatusCode;
      let code = awsErr?.Code || awsErr?.name || 'S3Error';
      let detail = awsErr?.message || '';

      if (httpStatus === 403 || code === 'Unknown') {
        try {
          await this.client.send(new ListObjectsV2Command({ Bucket: this.bucket, MaxKeys: 1 }));
        } catch (listErr) {
          const le = listErr as {
            name?: string;
            Code?: string;
            message?: string;
            $metadata?: { httpStatusCode?: number };
          };
          code = le?.Code || le?.name || code;
          detail = le?.message || detail;
        }
      }

      if (detail && detail !== 'UnknownError') {
        error = `${code}${httpStatus ? ` (HTTP ${httpStatus})` : ''}: ${detail}`;
      } else {
        error = httpStatus ? `${code} (HTTP ${httpStatus})` : code;
      }
    }
    return {
      provider: 'aws-s3',
      configured: true,
      bucketName: this.bucket,
      region: this.region,
      connected,
      status: connected ? 'connected' : 'unreachable',
      latencyMs,
      error,
    };
  }

  async uploadMenuImage(params: {
    restaurantId: string;
    version: number;
    fileName: string;
    mimeType: 'image/png' | 'image/jpeg';
    buffer: Buffer;
  }): Promise<StoredObjectResult> {
    const safeName = sanitizeFileName(params.fileName);
    const objectKey = `menus/${params.restaurantId}/v${params.version}-${Date.now()}-${safeName}`;

    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: objectKey,
          Body: params.buffer,
          ContentType: params.mimeType,
          CacheControl: 'public, max-age=31536000, immutable',
          Metadata: {
            restaurantId: params.restaurantId,
            version: String(params.version),
          },
        }),
      );
    } catch (err) {
      throw new AppError(
        502,
        'S3_UPLOAD_FAILED',
        `Cloud object storage upload failed: ${(err as Error).message}`,
      );
    }

    const retrievalUrl = await this.getRetrievalUrl(objectKey);
    return {
      objectKey,
      provider: 'aws-s3',
      retrievalUrl,
    };
  }

  async uploadImage(params: {
    folder: 'backgrounds' | 'items';
    restaurantId: string;
    fileName: string;
    mimeType: 'image/png' | 'image/jpeg';
    buffer: Buffer;
  }): Promise<StoredObjectResult> {
    const safeName = sanitizeFileName(params.fileName);
    const objectKey = `${params.folder}/${params.restaurantId}/${Date.now()}-${safeName}`;

    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: objectKey,
          Body: params.buffer,
          ContentType: params.mimeType,
          CacheControl: 'public, max-age=31536000, immutable',
          Metadata: {
            restaurantId: params.restaurantId,
            folder: params.folder,
          },
        }),
      );
    } catch (err) {
      throw new AppError(
        502,
        'S3_UPLOAD_FAILED',
        `Cloud object storage upload failed: ${(err as Error).message}`,
      );
    }

    const retrievalUrl = await this.getRetrievalUrl(objectKey);
    return {
      objectKey,
      provider: 'aws-s3',
      retrievalUrl,
    };
  }

  async getRetrievalUrl(objectKey: string): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: objectKey,
    });
    return getSignedUrl(this.client, command, { expiresIn: this.signedUrlTtl });
  }

  async deleteObject(objectKey: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: objectKey,
      }),
    );
  }
}

export class LocalFallbackStorageService implements IStorageService {
  private readonly baseDir: string;

  constructor(baseDir?: string) {
    this.baseDir = baseDir || path.resolve(process.cwd(), '.data', 'uploads');
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
  }

  getProviderName(): 'local-fallback' {
    return 'local-fallback';
  }

  async getStatus(): Promise<StorageStatusInfo> {
    return {
      provider: 'local-fallback',
      configured: false,
      bucketName: null,
      region: null,
      connected: false,
      status: 'not_configured',
      latencyMs: null,
    };
  }

  async uploadMenuImage(params: {
    restaurantId: string;
    version: number;
    fileName: string;
    mimeType: 'image/png' | 'image/jpeg';
    buffer: Buffer;
  }): Promise<StoredObjectResult> {
    const safeName = sanitizeFileName(params.fileName);
    const objectKey = `menus/${params.restaurantId}/v${params.version}-${Date.now()}-${safeName}`;
    const targetPath = resolveSafeSubpath(this.baseDir, objectKey);
    if (!targetPath) {
      throw new AppError(400, 'INVALID_OBJECT_KEY', 'Unsafe storage object path');
    }

    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(targetPath, params.buffer);

    return {
      objectKey,
      provider: 'local-fallback',
      retrievalUrl: `/api/v1/storage/objects/${encodeURIComponent(objectKey)}`,
    };
  }

  async uploadImage(params: {
    folder: 'backgrounds' | 'items';
    restaurantId: string;
    fileName: string;
    mimeType: 'image/png' | 'image/jpeg';
    buffer: Buffer;
  }): Promise<StoredObjectResult> {
    const safeName = sanitizeFileName(params.fileName);
    const objectKey = `${params.folder}/${params.restaurantId}/${Date.now()}-${safeName}`;
    const targetPath = resolveSafeSubpath(this.baseDir, objectKey);
    if (!targetPath) {
      throw new AppError(400, 'INVALID_OBJECT_KEY', 'Unsafe storage object path');
    }

    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(targetPath, params.buffer);

    return {
      objectKey,
      provider: 'local-fallback',
      retrievalUrl: `/api/v1/storage/objects/${encodeURIComponent(objectKey)}`,
    };
  }

  async getRetrievalUrl(objectKey: string): Promise<string> {
    return `/api/v1/storage/objects/${encodeURIComponent(objectKey)}`;
  }

  async deleteObject(objectKey: string): Promise<void> {
    const targetPath = resolveSafeSubpath(this.baseDir, objectKey);
    if (targetPath && fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath);
    }
  }

  readLocalObjectStream(objectKey: string): { fullPath: string; exists: boolean } | null {
    const targetPath = resolveSafeSubpath(this.baseDir, objectKey);
    if (!targetPath) return null;
    return {
      fullPath: targetPath,
      exists: fs.existsSync(targetPath),
    };
  }
}

export function createStorageService(options?: {
  forceLocal?: boolean;
  localBaseDir?: string;
}): IStorageService {
  if (!options?.forceLocal && appConfig.aws.isConfigured) {
    return new AwsS3StorageService();
  }
  return new LocalFallbackStorageService(options?.localBaseDir);
}
