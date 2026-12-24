import {
  CURRENT_KEY_VERSION,
  decryptSecret,
  encryptSecret,
} from "../features/auth/utils/encryption.ts";
import { logger } from "../lib/logger.ts";
import { closeDatabase, prisma } from "../lib/prisma.ts";

const BATCH_SIZE = 100;

interface EncryptedRow {
  id: string;
  data: Uint8Array;
  keyVersion: number;
}

interface EncryptedTable {
  name: string;
  readBatch: (afterId: string | null) => Promise<EncryptedRow[]>;
  update: (
    row: EncryptedRow,
    data: Uint8Array<ArrayBuffer>,
    keyVersion: number,
  ) => Promise<number>;
}

const totpSecrets: EncryptedTable = {
  name: "totp_secrets",
  async readBatch(afterId) {
    const rows = await prisma.totpSecret.findMany({
      where: {
        keyVersion: { not: CURRENT_KEY_VERSION },
        ...(afterId !== null && { userId: { gt: afterId } }),
      },
      select: { userId: true, secretEncrypted: true, keyVersion: true },
      orderBy: { userId: "asc" },
      take: BATCH_SIZE,
    });
    return rows.map((row) => ({
      id: row.userId,
      data: row.secretEncrypted,
      keyVersion: row.keyVersion,
    }));
  },
  async update(row, data, keyVersion) {
    const { count } = await prisma.totpSecret.updateMany({
      where: {
        userId: row.id,
        keyVersion: row.keyVersion,
        secretEncrypted: Uint8Array.from(row.data),
      },
      data: { secretEncrypted: data, keyVersion },
    });
    return count;
  },
};

const oauthAccounts: EncryptedTable = {
  name: "oauth_accounts",
  async readBatch(afterId) {
    const rows = await prisma.oAuthAccount.findMany({
      where: {
        refreshTokenEncrypted: { not: null },
        keyVersion: { not: CURRENT_KEY_VERSION },
        ...(afterId !== null && { id: { gt: afterId } }),
      },
      select: { id: true, refreshTokenEncrypted: true, keyVersion: true },
      orderBy: { id: "asc" },
      take: BATCH_SIZE,
    });
    return rows.flatMap((row) =>
      row.refreshTokenEncrypted
        ? [
            {
              id: row.id,
              data: row.refreshTokenEncrypted,
              keyVersion: row.keyVersion,
            },
          ]
        : [],
    );
  },
  async update(row, data, keyVersion) {
    const { count } = await prisma.oAuthAccount.updateMany({
      where: {
        id: row.id,
        keyVersion: row.keyVersion,
        refreshTokenEncrypted: Uint8Array.from(row.data),
      },
      data: { refreshTokenEncrypted: data, keyVersion },
    });
    return count;
  },
};

async function reencryptTable(
  table: EncryptedTable,
): Promise<{ reencrypted: number; failed: number }> {
  const result = { reencrypted: 0, failed: 0 };
  let lastId: string | null = null;

  while (true) {
    const batch: EncryptedRow[] = await table.readBatch(lastId);

    for (const row of batch) {
      try {
        const encrypted = encryptSecret(
          decryptSecret(row.data, row.keyVersion),
        );
        result.reencrypted += await table.update(
          row,
          Uint8Array.from(encrypted.data),
          encrypted.keyVersion,
        );
      } catch (err) {
        result.failed += 1;
        logger.error(
          { err, table: table.name, id: row.id, keyVersion: row.keyVersion },
          "Secret could not be re-encrypted",
        );
      }
    }

    lastId = batch.at(-1)?.id ?? null;
    if (batch.length < BATCH_SIZE) break;
  }

  return result;
}

try {
  for (const table of [totpSecrets, oauthAccounts]) {
    const { reencrypted, failed } = await reencryptTable(table);
    console.log(
      `${table.name}: ${reencrypted} row(s) re-encrypted to version ${CURRENT_KEY_VERSION}, ${failed} failed.`,
    );
    if (failed > 0) process.exitCode = 1;
  }
} catch (err) {
  console.error("Re-encryption failed:", err);
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
