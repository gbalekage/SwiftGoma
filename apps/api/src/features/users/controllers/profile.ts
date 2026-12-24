import type { Request, Response } from "express";
import { getAuth } from "../../auth/middlewares/require-auth.ts";
import { getProfile, updateProfile } from "../services/profile.ts";
import { parseUpdateProfile } from "../validations/profile.ts";

export async function getProfileHandler(
  _req: Request,
  res: Response,
): Promise<void> {
  const auth = getAuth(res);
  res.status(200).json({ profile: await getProfile(auth.userId) });
}

export async function updateProfileHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const auth = getAuth(res);
  const input = parseUpdateProfile(req.body);
  res.status(200).json({ profile: await updateProfile(auth.userId, input) });
}
