import { AppError } from "../../../errors/app-error.ts";

export const twoFactorAlreadyEnabled = () =>
  new AppError(
    409,
    "TWO_FACTOR_ALREADY_ENABLED",
    "Two-factor authentication is already enabled",
  );

export const twoFactorNotEnabled = () =>
  new AppError(
    409,
    "TWO_FACTOR_NOT_ENABLED",
    "Two-factor authentication is not enabled",
  );

export const twoFactorSetupNotStarted = () =>
  new AppError(
    409,
    "TWO_FACTOR_SETUP_NOT_STARTED",
    "Start two-factor setup before confirming it",
  );

export const twoFactorSetupExpired = () =>
  new AppError(
    410,
    "TWO_FACTOR_SETUP_EXPIRED",
    "Two-factor setup has expired, please start again",
  );

export type ReauthMethod = "passkey" | "password" | "sign_in_again";

export const reauthRequired = (
  methods: readonly ReauthMethod[] = ["sign_in_again"],
) =>
  new AppError(
    403,
    "REAUTH_REQUIRED",
    "Please confirm your identity to continue",
    {
      details: { methods },
    },
  );

export const invalidTwoFactorCode = (attemptsLeft?: number) =>
  new AppError(
    400,
    "INVALID_TWO_FACTOR_CODE",
    "Invalid code",
    attemptsLeft === undefined ? {} : { details: { attemptsLeft } },
  );

export const twoFactorPendingInvalid = () =>
  new AppError(
    401,
    "TWO_FACTOR_PENDING_INVALID",
    "Sign-in expired, please start again",
  );

export const twoFactorFactorNotAllowed = () =>
  new AppError(
    400,
    "TWO_FACTOR_FACTOR_NOT_ALLOWED",
    "This verification method is not available for this sign-in",
  );

export const twoFactorClientMismatch = () =>
  new AppError(
    400,
    "TWO_FACTOR_CLIENT_MISMATCH",
    "This sign-in was started on another app",
  );

export const twoFactorLocked = (retryAfterSeconds: number) =>
  new AppError(
    423,
    "TWO_FACTOR_LOCKED",
    "Too many failed attempts, two-factor verification is temporarily locked",
    { details: { retryAfterSeconds } },
  );

export const twoFactorRequiredForRole = () =>
  new AppError(
    403,
    "TWO_FACTOR_REQUIRED_FOR_ROLE",
    "Two-factor authentication cannot be disabled for this account",
  );
