import { AppError } from "../../../errors/app-error.ts";

export const adminCannotSelfDelete = () =>
  new AppError(
    403,
    "ADMIN_CANNOT_SELF_DELETE",
    "Admin accounts cannot be deleted this way",
  );

export const shopOwnerCannotDelete = () =>
  new AppError(
    409,
    "SHOP_OWNER_CANNOT_DELETE",
    "Transfer or close your shops before deleting your account",
  );

export const deletionAlreadyScheduled = () =>
  new AppError(
    409,
    "DELETION_ALREADY_SCHEDULED",
    "Account deletion is already scheduled",
  );

export const noDeletionScheduled = () =>
  new AppError(409, "NO_DELETION_SCHEDULED", "No account deletion is scheduled");

export const accountPendingDeletion = () =>
  new AppError(
    403,
    "ACCOUNT_PENDING_DELETION",
    "This account is scheduled for deletion: restore it to continue",
  );

export const userNotFound = () =>
  new AppError(404, "USER_NOT_FOUND", "User not found");

export const sameEmail = () =>
  new AppError(400, "SAME_EMAIL", "This is already your email address");

export const emailChangeExpired = () =>
  new AppError(
    400,
    "EMAIL_CHANGE_EXPIRED",
    "No email change in progress, or it has expired",
  );

export const emailTaken = () =>
  new AppError(409, "EMAIL_TAKEN", "This email address is already in use");
