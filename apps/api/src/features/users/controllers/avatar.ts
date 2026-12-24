import type { Request, Response } from "express";
import { getAuth } from "../../auth/middlewares/require-auth.ts";
import { removeAvatar, replaceAvatar } from "../services/avatar.ts";
import { avatarUnsupportedType } from "../utils/user-errors.ts";

export async function replaceAvatarHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const auth = getAuth(res);
  const body: unknown = req.body;
  if (!Buffer.isBuffer(body) || body.length === 0) {
    throw avatarUnsupportedType();
  }
  res.status(200).json({ profile: await replaceAvatar(auth.userId, body) });
}

export async function removeAvatarHandler(
  _req: Request,
  res: Response,
): Promise<void> {
  const auth = getAuth(res);
  res.status(200).json({ profile: await removeAvatar(auth.userId) });
}
