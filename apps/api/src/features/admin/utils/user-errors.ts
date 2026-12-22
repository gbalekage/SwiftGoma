import { AppError } from "../../../errors/app-error.ts";

export const cannotTargetSelf = () =>
  new AppError(403, "CANNOT_TARGET_SELF", "You cannot act on your own account");

export const cannotTargetAdmin = () =>
  new AppError(403, "CANNOT_TARGET_ADMIN", "You cannot act on an admin account");

export const userDeleted = () =>
  new AppError(409, "USER_DELETED", "This account has been deleted");

export const alreadySuspended = () =>
  new AppError(409, "ALREADY_SUSPENDED", "This account is already suspended");

export const notSuspended = () =>
  new AppError(409, "NOT_SUSPENDED", "This account is not suspended");
