import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { env, isStorageConfigured } from "../config/env.ts";
import { AppError } from "../errors/app-error.ts";
import { logger } from "./logger.ts";

const REQUEST_TIMEOUT_MS = 15_000;

const client = isStorageConfigured
  ? new S3Client({
      region: "auto",
      endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      },
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    })
  : null;

export const storageNotConfigured = () =>
  new AppError(
    503,
    "STORAGE_NOT_CONFIGURED",
    "Photo storage is not configured",
  );

const storageUnavailable = (cause: unknown) =>
  new AppError(
    503,
    "STORAGE_UNAVAILABLE",
    "Photo storage is unavailable, try again later",
    { cause },
  );

export async function putPublicObject(
  key: string,
  body: Buffer,
  contentType: string,
): Promise<void> {
  if (!client) throw storageNotConfigured();
  try {
    await client.send(
      new PutObjectCommand({
        Bucket: env.R2_BUCKET,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: "public, max-age=31536000, immutable",
      }),
      { abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
    );
  } catch (err) {
    logger.error({ err, key }, "Could not upload object to storage");
    throw storageUnavailable(err);
  }
}

export async function deletePublicObject(key: string): Promise<void> {
  if (!client) throw storageNotConfigured();
  await client.send(
    new DeleteObjectCommand({ Bucket: env.R2_BUCKET, Key: key }),
    { abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
  );
}

export function deletePublicObjectLater(
  key: string,
  context: Record<string, unknown> = {},
): void {
  deletePublicObject(key).catch((err: unknown) => {
    logger.warn(
      { ...context, err, key },
      "Could not delete object from storage",
    );
  });
}

export function publicUrl(key: string | null): string | null {
  if (!key || !env.R2_PUBLIC_BASE_URL) return null;
  return `${env.R2_PUBLIC_BASE_URL}/${key}`;
}
