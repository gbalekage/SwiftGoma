import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env, previousEncryptionKeys } from "../../../config/env.ts";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

export const CURRENT_KEY_VERSION = env.AUTH_ENCRYPTION_KEY_VERSION;

function keyFor(version: number): Buffer {
  const key =
    version === CURRENT_KEY_VERSION
      ? env.AUTH_ENCRYPTION_KEY
      : previousEncryptionKeys.get(version);
  if (key === undefined) {
    throw new Error(
      `Unknown encryption key version ${version}: add it to AUTH_ENCRYPTION_PREVIOUS_KEYS`,
    );
  }
  return Buffer.from(key, "base64url");
}

export function encryptSecret(plaintext: Uint8Array): {
  data: Uint8Array;
  keyVersion: number;
} {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, keyFor(CURRENT_KEY_VERSION), iv, {
    authTagLength: TAG_LENGTH,
  });
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const data = Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
  return { data: new Uint8Array(data), keyVersion: CURRENT_KEY_VERSION };
}

export function decryptSecret(data: Uint8Array, keyVersion: number): Buffer {
  const buf = Buffer.from(data);
  if (buf.length <= IV_LENGTH + TAG_LENGTH) {
    throw new Error("Encrypted secret is too short");
  }
  const iv = buf.subarray(0, IV_LENGTH);
  const tag = buf.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const ciphertext = buf.subarray(IV_LENGTH + TAG_LENGTH);

  const decipher = createDecipheriv(ALGORITHM, keyFor(keyVersion), iv, {
    authTagLength: TAG_LENGTH,
  });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
