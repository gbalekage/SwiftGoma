import type { Request, Response } from "express";
import { getAuth } from "../../auth/middlewares/require-auth.ts";
import { getAdminMe } from "../services/me.ts";

export async function adminMeHandler(
  _req: Request,
  res: Response,
): Promise<void> {
  const result = await getAdminMe(getAuth(res));
  res.status(200).json(result);
}
