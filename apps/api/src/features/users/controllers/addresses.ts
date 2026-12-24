import type { Request, Response } from "express";
import { getAuth } from "../../auth/middlewares/require-auth.ts";
import { parseUuidParam } from "../../auth/validations/common.ts";
import {
  createAddress,
  deleteAddress,
  listAddresses,
  setDefaultAddress,
  updateAddress,
} from "../services/addresses.ts";
import {
  parseCreateAddress,
  parseUpdateAddress,
} from "../validations/addresses.ts";

export async function listAddressesHandler(
  _req: Request,
  res: Response,
): Promise<void> {
  const auth = getAuth(res);
  res.status(200).json({ items: await listAddresses(auth.userId) });
}

export async function createAddressHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const auth = getAuth(res);
  const input = parseCreateAddress(req.body);
  res.status(201).json({ address: await createAddress(auth.userId, input) });
}

export async function updateAddressHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const auth = getAuth(res);
  const id = parseUuidParam(req.params.id);
  const input = parseUpdateAddress(req.body);
  const address = await updateAddress(auth.userId, id, input);
  res.status(200).json({ address });
}

export async function setDefaultAddressHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const auth = getAuth(res);
  const id = parseUuidParam(req.params.id);
  res.status(200).json({ address: await setDefaultAddress(auth.userId, id) });
}

export async function deleteAddressHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const auth = getAuth(res);
  const id = parseUuidParam(req.params.id);
  await deleteAddress(auth.userId, id);
  res.status(204).end();
}
