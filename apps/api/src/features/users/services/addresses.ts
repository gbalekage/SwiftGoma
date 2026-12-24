import { conflict } from "../../../errors/app-error.ts";
import { Prisma } from "../../../generated/prisma/client.ts";
import { prisma } from "../../../lib/prisma.ts";
import { ADDRESS_LIMIT } from "../config/users-policy.ts";
import { addressLimitReached, addressNotFound } from "../utils/user-errors.ts";

const MAX_ATTEMPTS = 2;

const ADDRESS_SELECT = {
  id: true,
  label: true,
  latitude: true,
  longitude: true,
  accuracyM: true,
  reference: true,
  quarter: true,
  contactName: true,
  contactPhone: true,
  instructions: true,
  isDefault: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.UserAddressSelect;

type AddressRow = Prisma.UserAddressGetPayload<{
  select: typeof ADDRESS_SELECT;
}>;

export interface OptionalAddressFields {
  accuracyM?: number | null;
  quarter?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  instructions?: string | null;
  isDefault?: boolean;
}

export interface CreateAddressInput extends OptionalAddressFields {
  label: string;
  latitude: number;
  longitude: number;
  reference: string;
}

export type UpdateAddressInput = Partial<CreateAddressInput>;

function toAddress(row: AddressRow) {
  return {
    ...row,
    latitude: row.latitude.toNumber(),
    longitude: row.longitude.toNumber(),
  };
}

export type Address = ReturnType<typeof toAddress>;

function isUniqueViolation(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002"
  );
}

async function addressTransaction<T>(
  userId: string,
  run: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${userId}::uuid FOR UPDATE`;
        return run(tx);
      });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      if (attempt >= MAX_ATTEMPTS) throw conflict();
    }
  }
}

async function clearDefault(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<void> {
  await tx.userAddress.updateMany({
    where: { userId, isDefault: true },
    data: { isDefault: false },
  });
}

async function findOwnAddress(
  tx: Prisma.TransactionClient,
  userId: string,
  id: string,
): Promise<{ isDefault: boolean }> {
  const address = await tx.userAddress.findFirst({
    where: { id, userId },
    select: { isDefault: true },
  });
  if (!address) throw addressNotFound();
  return address;
}

export async function listAddresses(userId: string): Promise<Address[]> {
  const rows = await prisma.userAddress.findMany({
    where: { userId },
    select: ADDRESS_SELECT,
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }, { id: "desc" }],
  });
  return rows.map(toAddress);
}

export async function createAddress(
  userId: string,
  input: CreateAddressInput,
): Promise<Address> {
  return addressTransaction(userId, async (tx) => {
    const count = await tx.userAddress.count({ where: { userId } });
    if (count >= ADDRESS_LIMIT) throw addressLimitReached();

    const isDefault = count === 0 || input.isDefault === true;
    if (isDefault) await clearDefault(tx, userId);

    const row = await tx.userAddress.create({
      data: { ...input, userId, isDefault },
      select: ADDRESS_SELECT,
    });
    return toAddress(row);
  });
}

export async function updateAddress(
  userId: string,
  id: string,
  input: UpdateAddressInput,
): Promise<Address> {
  const { isDefault, ...fields } = input;
  return addressTransaction(userId, async (tx) => {
    const current = await findOwnAddress(tx, userId, id);
    const becomesDefault = isDefault === true && !current.isDefault;
    if (becomesDefault) await clearDefault(tx, userId);

    const row = await tx.userAddress.update({
      where: { id, userId },
      data: { ...fields, ...(becomesDefault ? { isDefault: true } : {}) },
      select: ADDRESS_SELECT,
    });
    return toAddress(row);
  });
}

export async function setDefaultAddress(
  userId: string,
  id: string,
): Promise<Address> {
  return updateAddress(userId, id, { isDefault: true });
}

export async function deleteAddress(userId: string, id: string): Promise<void> {
  await addressTransaction(userId, async (tx) => {
    const current = await findOwnAddress(tx, userId, id);
    await tx.userAddress.delete({ where: { id, userId } });
    if (!current.isDefault) return;

    const next = await tx.userAddress.findFirst({
      where: { userId },
      select: { id: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    if (!next) return;
    await tx.userAddress.update({
      where: { id: next.id, userId },
      data: { isDefault: true },
    });
  });
}
