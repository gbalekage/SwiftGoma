import { AppError } from "../../../errors/app-error.ts";

export const passkeyNotConfigured = () =>
  new AppError(503, "PASSKEY_NOT_CONFIGURED", "Passkeys are not configured");

export const passkeyLimitReached = (max: number) =>
  new AppError(
    409,
    "PASSKEY_LIMIT_REACHED",
    "You have reached the maximum number of passkeys",
    { details: { max } },
  );

export const passkeyChallengeInvalid = () =>
  new AppError(
    400,
    "PASSKEY_CHALLENGE_INVALID",
    "Invalid or expired passkey challenge, please start again",
  );

export const passkeyVerificationFailed = (status: 400 | 401) =>
  new AppError(
    status,
    "PASSKEY_VERIFICATION_FAILED",
    "The passkey could not be verified",
  );

export const passkeyAlreadyRegistered = () =>
  new AppError(
    409,
    "PASSKEY_ALREADY_REGISTERED",
    "This passkey is already registered",
  );

export const passkeyCounterError = () =>
  new AppError(
    401,
    "PASSKEY_COUNTER_ERROR",
    "This passkey was blocked because it may have been copied",
  );

export const passkeyNotFound = () =>
  new AppError(404, "PASSKEY_NOT_FOUND", "Passkey not found");

export const sensitiveActionAlreadyConfirmed = () =>
  new AppError(
    409,
    "SENSITIVE_ACTION_ALREADY_CONFIRMED",
    "This action has already been confirmed",
  );
