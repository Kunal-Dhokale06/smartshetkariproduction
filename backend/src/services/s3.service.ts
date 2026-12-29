import { env } from '../config/env.config';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

/**
 * Persistent object storage wrapper backed by AWS S3 (when configured).
 * Falls back cleanly via isConfigured() so BillController can store in Neon PostgreSQL when S3 env vars are absent.
 */
export class S3Service {
  private client: S3Client | null;
  private bucket: string;

  constructor() {
    this.bucket = (env.AWS_S3_BUCKET || '').trim();
    const hasCreds = Boolean(
      this.bucket &&
        (env.AWS_ACCESS_KEY_ID || '').trim() &&
        (env.AWS_SECRET_ACCESS_KEY || '').trim()
    );
    this.client = hasCreds
      ? new S3Client({
          region: env.AWS_REGION || 'ap-south-1',
          credentials: {
            accessKeyId: env.AWS_ACCESS_KEY_ID,
            secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
          },
        })
      : null;
  }

  isConfigured(): boolean {
    return Boolean(this.client && this.bucket);
  }

  async uploadBuffer(key: string, buffer: Buffer, contentType: string): Promise<string> {
    if (!this.client || !this.bucket) {
      throw new Error('AWS S3 is not configured');
    }
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: buffer,
        ContentType: contentType,
      })
    );
    return `s3://${key}`;
  }

  async getObjectBuffer(key: string): Promise<{ buffer: Buffer; contentType?: string }> {
    if (!this.client || !this.bucket) {
      throw new Error('AWS S3 is not configured');
    }
    const resp = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      })
    );
    const bytes = await resp.Body?.transformToByteArray();
    if (!bytes) {
      throw new Error('Empty S3 object');
    }
    return {
      buffer: Buffer.from(bytes),
      contentType: resp.ContentType,
    };
  }

  async deleteObject(key: string): Promise<void> {
    if (!this.client || !this.bucket) return;
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key,
      })
    );
  }

  async generateUploadUrl(key: string, contentType: string, expiresInSec = 300): Promise<string> {
    if (!this.client || !this.bucket) {
      throw new Error('AWS S3 is not configured');
    }
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
    });
    return getSignedUrl(this.client, command, { expiresIn: expiresInSec });
  }

  async generateDownloadUrl(key: string, expiresInSec = 600): Promise<string> {
    if (!this.client || !this.bucket) {
      throw new Error('AWS S3 is not configured');
    }
    const command = new GetObjectCommand({ Bucket: this.bucket, Key: key });
    return getSignedUrl(this.client, command, { expiresIn: expiresInSec });
  }
}

export const s3Service = new S3Service();
