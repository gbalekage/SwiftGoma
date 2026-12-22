import { AppError } from "../../../errors/app-error.ts";

export const sessionNotFound = () =>
  new AppError(404, "SESSION_NOT_FOUND", "Session not found");

export const sessionIsCurrent = () =>
  new AppError(
    409,
    "SESSION_IS_CURRENT",
    "Use sign-out to end the session you are using",
  );

export const deviceNotFound = () =>
  new AppError(404, "DEVICE_NOT_FOUND", "Device not found");

export const deviceIsCurrent = () =>
  new AppError(
    409,
    "DEVICE_IS_CURRENT",
    "You cannot remove the device you are using",
  );

export const lastTrustedDevice = () =>
  new AppError(
    409,
    "LAST_TRUSTED_DEVICE",
    "This is your last trusted device: it is needed to approve new sign-ins",
  );

export const deviceNotTrusted = () =>
  new AppError(403, "DEVICE_NOT_TRUSTED", "Only a trusted device can do this");

export const deviceApprovalNotFound = () =>
  new AppError(
    404,
    "DEVICE_APPROVAL_NOT_FOUND",
    "Approval request not found or expired",
  );

export const deviceApprovalCodeMismatch = () =>
  new AppError(
    400,
    "DEVICE_APPROVAL_CODE_MISMATCH",
    "The code does not match: the sign-in was refused",
  );

export const deviceApprovalNotAvailable = () =>
  new AppError(
    403,
    "DEVICE_APPROVAL_NOT_AVAILABLE",
    "Device approval is not available for this account or app",
  );
