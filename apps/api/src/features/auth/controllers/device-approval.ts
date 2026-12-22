import type { Request, Response } from "express";
import { getAuth } from "../middlewares/require-auth.ts";
import {
  approveRequest,
  denyRequest,
  getApprovalStatus,
  listPendingApprovals,
} from "../services/device-approval.ts";
import {
  getAuthRequestContext,
  getRequestMeta,
} from "../utils/request-context.ts";
import {
  parseApprovalId,
  parseApprovalStatus,
  parseApproveRequest,
} from "../validations/device-approval.ts";
import { sendSignInResult } from "./sign-in.ts";

function noStore(res: Response): void {
  res.setHeader("Cache-Control", "no-store");
}

export async function deviceApprovalStatusHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const ctx = getAuthRequestContext(req);
  const { pendingToken } = parseApprovalStatus(req.body);
  const outcome = await getApprovalStatus(pendingToken, ctx);
  if (outcome.status === "approved") {
    sendSignInResult(res, ctx, outcome.result);
    return;
  }
  res.status(200).json(outcome);
}

export async function listPendingApprovalsHandler(
  _req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  res.status(200).json({ approvals: await listPendingApprovals(auth) });
}

export async function approveDeviceHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  const id = parseApprovalId(req.params.id);
  const { matchCode } = parseApproveRequest(req.body);
  await approveRequest(auth, id, matchCode, getRequestMeta(req));
  res.status(204).end();
}

export async function denyDeviceHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  const id = parseApprovalId(req.params.id);
  await denyRequest(auth, id, getRequestMeta(req));
  res.status(204).end();
}
