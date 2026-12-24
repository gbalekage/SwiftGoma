import type { Request, Response } from "express";
import { getAuth } from "../../auth/middlewares/require-auth.ts";
import {
  getNotificationPreferences,
  updateNotificationPreferences,
} from "../services/notification-preferences.ts";
import { parseNotificationPreferences } from "../validations/notification-preferences.ts";

export async function getNotificationPreferencesHandler(
  _req: Request,
  res: Response,
): Promise<void> {
  const auth = getAuth(res);
  res
    .status(200)
    .json({ preferences: await getNotificationPreferences(auth.userId) });
}

export async function updateNotificationPreferencesHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const auth = getAuth(res);
  const patch = parseNotificationPreferences(req.body, auth.role);
  const preferences = await updateNotificationPreferences(auth.userId, patch);
  res.status(200).json({ preferences });
}
