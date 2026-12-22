import type { Request, Response } from "express";
import { getAuth } from "../middlewares/require-auth.ts";
import {
  listDevices,
  removeDevice,
  renameDevice,
} from "../services/devices.ts";
import { getRequestMeta } from "../utils/request-context.ts";
import { parseDeviceId, parseDeviceRename } from "../validations/devices.ts";

function noStore(res: Response): void {
  res.setHeader("Cache-Control", "no-store");
}

export async function listDevicesHandler(
  _req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  res.status(200).json({ devices: await listDevices(auth) });
}

export async function renameDeviceHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  const id = parseDeviceId(req.params.id);
  const { name } = parseDeviceRename(req.body);
  const device = await renameDevice(auth, id, name, getRequestMeta(req));
  res.status(200).json({ device });
}

export async function removeDeviceHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  const id = parseDeviceId(req.params.id);
  await removeDevice(auth, id, getRequestMeta(req));
  res.status(204).end();
}
