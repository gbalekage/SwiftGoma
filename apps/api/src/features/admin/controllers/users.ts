import type { Request, Response } from "express";
import type { AuthContext } from "../../auth/types.ts";
import { getAuth } from "../../auth/middlewares/require-auth.ts";
import {
  getRequestMeta,
  type RequestMeta,
} from "../../auth/utils/request-context.ts";
import {
  adminDeleteUser,
  adminRemoveAvatar,
  adminResetTwoFactor,
  adminRevokeSessions,
  getUserDetail,
  listUsers,
  reactivateUser,
  suspendUser,
} from "../services/users.ts";
import {
  parseAdminReason,
  parseListUsersQuery,
  parseUserId,
} from "../validations/users.ts";

export async function listUsersHandler(
  req: Request,
  res: Response,
): Promise<void> {
  res.status(200).json(await listUsers(parseListUsersQuery(req.query)));
}

export async function getUserHandler(
  req: Request,
  res: Response,
): Promise<void> {
  res.status(200).json(await getUserDetail(parseUserId(req.params.id)));
}

type UserAction = (
  auth: AuthContext,
  id: string,
  reason: string,
  meta: RequestMeta,
) => Promise<unknown>;

function actionHandler(action: UserAction, status: 200 | 204 = 200) {
  return async (req: Request, res: Response): Promise<void> => {
    const auth = getAuth(res);
    const id = parseUserId(req.params.id);
    const { reason } = parseAdminReason(req.body);
    const result = await action(auth, id, reason, getRequestMeta(req));
    if (status === 204) res.status(204).end();
    else res.status(200).json(result);
  };
}

export const suspendUserHandler = actionHandler(suspendUser);
export const reactivateUserHandler = actionHandler(reactivateUser);
export const revokeUserSessionsHandler = actionHandler(adminRevokeSessions);
export const resetUserTwoFactorHandler = actionHandler(adminResetTwoFactor);
export const removeUserAvatarHandler = actionHandler(adminRemoveAvatar);
export const deleteUserHandler = actionHandler(adminDeleteUser, 204);
