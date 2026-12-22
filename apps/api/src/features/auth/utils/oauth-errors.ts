import { AppError } from "../../../errors/app-error.ts";

export const oauthNonceInvalid = () =>
  new AppError(400, "OAUTH_NONCE_INVALID", "Invalid or expired nonce");

export const oauthTokenInvalid = () =>
  new AppError(401, "OAUTH_TOKEN_INVALID", "Invalid identity token");

export const oauthEmailUnverified = () =>
  new AppError(
    400,
    "OAUTH_EMAIL_UNVERIFIED",
    "The provider email address is not verified",
  );

export const oauthEmailMissing = () =>
  new AppError(
    400,
    "OAUTH_EMAIL_MISSING",
    "The provider did not share an email address",
  );

export const oauthLinkRequired = () =>
  new AppError(
    409,
    "OAUTH_LINK_REQUIRED",
    "Sign in with your email, then link this provider from your settings",
  );

export const oauthAccountInUse = () =>
  new AppError(
    409,
    "OAUTH_ACCOUNT_IN_USE",
    "This provider account is linked to another user",
  );

export const oauthProviderAlreadyLinked = () =>
  new AppError(
    409,
    "OAUTH_PROVIDER_ALREADY_LINKED",
    "This provider is already linked to your account",
  );

export const oauthProviderNotLinked = () =>
  new AppError(
    404,
    "OAUTH_PROVIDER_NOT_LINKED",
    "This provider is not linked to your account",
  );

export const oauthProviderNotAllowed = () =>
  new AppError(
    403,
    "OAUTH_PROVIDER_NOT_ALLOWED",
    "This sign-in method is not available on this app",
  );

export const oauthNotConfigured = () =>
  new AppError(
    503,
    "OAUTH_NOT_CONFIGURED",
    "This sign-in method is not configured",
  );

export const accountNotFound = () =>
  new AppError(404, "ACCOUNT_NOT_FOUND", "No account found for this email");
