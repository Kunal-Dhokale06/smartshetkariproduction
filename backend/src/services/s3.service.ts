import { env } from '../config/env.config';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

/**
 * Simple wrapper around AWS S3 for generating signed URLs for direct browser uploads.
 * It does NOT perform any file handling on the server – the client uploads straight to S3.
 */
export class S3Service {
  private client: S3Client;
  private bucket: string;

  constructor() {
    this.bucket = env.AWS_S3_BUCKET;
    this.client = new S3Client({
      region: env.AWS_REGION,
      credentials: {
        accessKeyId: env.AWS_ACCESS_KEY_ID,
        secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
      },
    });
  }

  /**
   * Generate a signed PUT URL that the client can use to upload a file.
   * The caller should provide the desired object key (e.g., "posts/<uuid>.jpg") and MIME type.
   */
  async generateUploadUrl(key: string, contentType: string, expiresInSec = 300): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
    });
    return getSignedUrl(this.client, command, { expiresIn: expiresInSec });
  }

  /**
   * Generate a signed GET URL for serving media (optional convenience).
   */
  async generateDownloadUrl(key: string, expiresInSec = 600): Promise<string> {
    const command = new GetObjectCommand({ Bucket: this.bucket, Key: key });
    return getSignedUrl(this.client, command, { expiresIn: expiresInSec });
  }
}

export const s3Service = new S3Service();
