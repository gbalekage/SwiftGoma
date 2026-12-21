import { Router } from "express";
import {
  loginEmailLimit,
  loginIpLimit,
  otpSendEmailLimit,
  otpSendIpLimit,
  twoFactorUserLimit,
} from "../../../middlewares/auth-rate-limit.ts";
import {
  appleSignInHandler,
  googleSignInHandler,
  linkProviderHandler,
  listLinkedAccountsHandler,
  oauthNonceHandler,
  unlinkProviderHandler,
} from "../controllers/oauth.ts";
import { getSessionHandler, signOutHandler } from "../controllers/session.ts";
import {
  requestEmailSignInHandler,
  verifyEmailSignInHandler,
} from "../controllers/sign-in.ts";
import {
  resendSignUpCodeHandler,
  signUpHandler,
  verifySignUpHandler,
} from "../controllers/sign-up.ts";
import {
  confirmTotpSetupHandler,
  disableTwoFactorHandler,
  regenerateRecoveryCodesHandler,
  startTotpSetupHandler,
  twoFactorStatusHandler,
  verifyRecoveryCodeHandler,
  verifyTotpHandler,
} from "../controllers/two-factor.ts";
import { requireAuth } from "../middlewares/require-auth.ts";
import {
  deletePasskeyHandler,
  listPasskeysHandler,
  passkeyReauthOptionsHandler,
  passkeyReauthVerifyHandler,
  passkeyRegisterOptionsHandler,
  passkeyRegisterVerifyHandler,
  passkeySignInOptionsHandler,
  passkeySignInVerifyHandler,
  renamePasskeyHandler,
} from "../controllers/passkeys.ts";
import {
  changePasswordHandler,
  passwordReauthHandler,
  passwordResetConfirmHandler,
  passwordResetRequestHandler,
  passwordSignInHandler,
  passwordStatusHandler,
  removePasswordHandler,
  setPasswordHandler,
} from "../controllers/password.ts";

export const authRouter: Router = Router();

authRouter.post("/sign-up", otpSendIpLimit, otpSendEmailLimit, signUpHandler);
authRouter.post(
  "/sign-up/resend",
  otpSendIpLimit,
  otpSendEmailLimit,
  resendSignUpCodeHandler,
);
authRouter.post(
  "/sign-up/verify",
  loginIpLimit,
  loginEmailLimit,
  verifySignUpHandler,
);

authRouter.post(
  "/sign-in/email-otp",
  otpSendIpLimit,
  otpSendEmailLimit,
  requestEmailSignInHandler,
);
authRouter.post(
  "/sign-in/email-otp/verify",
  loginIpLimit,
  loginEmailLimit,
  verifyEmailSignInHandler,
);

authRouter.get(
  "/session",
  requireAuth({ allowPendingTwoFactor: true }),
  getSessionHandler,
);
authRouter.post(
  "/sign-out",
  requireAuth({ allowPendingTwoFactor: true }),
  signOutHandler,
);

// ─── Two-factor ───

authRouter.post(
  "/two-factor/totp/setup",
  requireAuth({ allowPendingTwoFactor: true }),
  startTotpSetupHandler,
);
authRouter.post(
  "/two-factor/totp/confirm",
  requireAuth({ allowPendingTwoFactor: true }),
  twoFactorUserLimit,
  confirmTotpSetupHandler,
);
authRouter.post("/two-factor/verify-totp", loginIpLimit, verifyTotpHandler);
authRouter.post(
  "/two-factor/verify-recovery-code",
  loginIpLimit,
  verifyRecoveryCodeHandler,
);
authRouter.get("/two-factor/status", requireAuth(), twoFactorStatusHandler);
authRouter.post(
  "/two-factor/recovery-codes/regenerate",
  requireAuth(),
  twoFactorUserLimit,
  regenerateRecoveryCodesHandler,
);
authRouter.post(
  "/two-factor/disable",
  requireAuth(),
  twoFactorUserLimit,
  disableTwoFactorHandler,
);

authRouter.post("/oauth/nonce", otpSendIpLimit, oauthNonceHandler);
authRouter.post("/oauth/google", loginIpLimit, googleSignInHandler);
authRouter.post("/oauth/apple", loginIpLimit, appleSignInHandler);

authRouter.get("/linked-accounts", requireAuth(), listLinkedAccountsHandler);
authRouter.post(
  "/linked-accounts/:provider",
  requireAuth(),
  twoFactorUserLimit,
  linkProviderHandler,
);
authRouter.delete(
  "/linked-accounts/:provider",
  requireAuth(),
  twoFactorUserLimit,
  unlinkProviderHandler,
);

// ─── Passkeys (fixed paths before /passkeys/:id) ───

authRouter.post(
  "/passkeys/register/options",
  requireAuth(),
  twoFactorUserLimit,
  passkeyRegisterOptionsHandler,
);
authRouter.post(
  "/passkeys/register/verify",
  requireAuth(),
  twoFactorUserLimit,
  passkeyRegisterVerifyHandler,
);
authRouter.post(
  "/passkeys/sign-in/options",
  otpSendIpLimit,
  passkeySignInOptionsHandler,
);
authRouter.post(
  "/passkeys/sign-in/verify",
  loginIpLimit,
  passkeySignInVerifyHandler,
);
authRouter.post(
  "/passkeys/reauth/options",
  requireAuth(),
  twoFactorUserLimit,
  passkeyReauthOptionsHandler,
);
authRouter.post(
  "/passkeys/reauth/verify",
  requireAuth(),
  twoFactorUserLimit,
  passkeyReauthVerifyHandler,
);
authRouter.get("/passkeys", requireAuth(), listPasskeysHandler);
authRouter.patch("/passkeys/:id", requireAuth(), renamePasskeyHandler);
authRouter.delete(
  "/passkeys/:id",
  requireAuth(),
  twoFactorUserLimit,
  deletePasskeyHandler,
);

// ─── Password (/password/* before /password) ───

authRouter.post(
  "/password/sign-in",
  loginIpLimit,
  loginEmailLimit,
  passwordSignInHandler,
);
authRouter.post(
  "/password/reset/request",
  otpSendIpLimit,
  otpSendEmailLimit,
  passwordResetRequestHandler,
);
authRouter.post(
  "/password/reset/confirm",
  loginIpLimit,
  loginEmailLimit,
  passwordResetConfirmHandler,
);
authRouter.post(
  "/password/reauth",
  requireAuth(),
  twoFactorUserLimit,
  passwordReauthHandler,
);
authRouter.get("/password", requireAuth(), passwordStatusHandler);
authRouter.post(
  "/password",
  requireAuth(),
  twoFactorUserLimit,
  setPasswordHandler,
);
authRouter.patch(
  "/password",
  requireAuth(),
  twoFactorUserLimit,
  changePasswordHandler,
);
authRouter.delete(
  "/password",
  requireAuth(),
  twoFactorUserLimit,
  removePasswordHandler,
);
