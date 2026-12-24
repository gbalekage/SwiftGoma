import { randomUUID } from "node:crypto";
import { isStorageConfigured } from "../../../config/env.ts";
import { processAvatar } from "../../../lib/images.ts";
import { prisma } from "../../../lib/prisma.ts";
import {
  deletePublicObjectLater,
  putPublicObject,
  storageNotConfigured,
} from "../../../lib/storage.ts";
import { userNotFound } from "../../auth/utils/account-errors.ts";
import { avatarChangedMeanwhile, avatarNotSet } from "../utils/user-errors.ts";
import { getProfile, type Profile } from "./profile.ts";

async function readAvatarKey(userId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { avatarKey: true },
  });

  if (!user) throw userNotFound();
  return user.avatarKey;
}

async function swapAvatarKey(
  userId: string,
  previousKey: string | null,
  nextKey: string | null,
): Promise<boolean> {
  const { count } = await prisma.user.updateMany({
    where: { id: userId, avatarKey: previousKey },
    data: {
      avatarKey: nextKey,
    },
  });

  return count > 0;
}

export async function replaceAvatar(
  userId: string,
  input: Buffer,
): Promise<Profile> {
  if (!isStorageConfigured) throw storageNotConfigured();

  const previousKey = await readAvatarKey(userId);
  const image = await processAvatar(input);
  const key = `avatars/${userId}/${randomUUID()}.webp`;
  await putPublicObject(key, image, "image/webp");

  if (!(await swapAvatarKey(userId, previousKey, key))) {
    deletePublicObjectLater(key, { userId, reason: "avatar_conflict" });
    throw avatarChangedMeanwhile();
  }

  if (previousKey) {
    deletePublicObjectLater(previousKey, {
      userId,
      reason: "avatar_replaced",
    });
  }
  return getProfile(userId);
}

export async function removeAvatar(userId: string): Promise<Profile> {
  const previousKey = await readAvatarKey(userId);
  if (!previousKey) throw avatarNotSet();

  if (!(await swapAvatarKey(userId, previousKey, null))) {
    throw avatarChangedMeanwhile();
  }

  deletePublicObjectLater(previousKey, { userId, reason: "avatar_removed" });
  return getProfile(userId);
}
