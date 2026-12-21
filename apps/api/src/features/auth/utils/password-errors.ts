import { AppError } from "../../../errors/app-error.ts";
import type { PasswordWeakness } from "./password.ts";

export const weakPassword = (reason: PasswordWeakness) =>
  new AppError(400, "WEAK_PASSWORD", "This password is too weak", {
    details: { reason },
  });

export const invalidCredentials = () =>
  new AppError(401, "INVALID_CREDENTIALS", "Email ou mot de passe incorrect");

export const passwordAlreadySet = () =>
  new AppError(
    409,
    "PASSWORD_ALREADY_SET",
    "A password is already set on this account",
  );

export const passwordNotSet = () =>
  new AppError(409, "PASSWORD_NOT_SET", "No password is set on this account");

export const passwordLocked = (retryAfterSeconds: number) =>
  new AppError(
    423,
    "PASSWORD_LOCKED",
    "Too many failed attempts, password verification is temporarily locked",
    { details: { retryAfterSeconds } },
  );

export const passwordSignInLocked = (retryAfterSeconds: number) =>
  new AppError(
    429,
    "PASSWORD_SIGN_IN_LOCKED",
    "Too many failed attempts, password sign-in is temporarily locked",
    { details: { retryAfterSeconds } },
  );
