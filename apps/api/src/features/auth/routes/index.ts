import { Router } from "express";
import {
  deviceApprovalPollLimit,
  loginEmailLimit,
  loginIpLimit,
  otpSendEmailLimit,
  otpSendIpLimit,
  twoFactorUserLimit,
} from "../../../middlewares/auth-rate-limit.ts";
import {
  confirmEmailChangeHandler,
  deleteAccountHandler,
  requestEmailChangeHandler,
  securityEventsHandler,
  restoreAccountHandler,
} from "../controllers/account.ts";
import {
  approveDeviceHandler,
  denyDeviceHandler,
  deviceApprovalStatusHandler,
  listPendingApprovalsHandler,
} from "../controllers/device-approval.ts";
import {
  listDevicesHandler,
  removeDeviceHandler,
  renameDeviceHandler,
} from "../controllers/devices.ts";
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
  listSessionsHandler,
  revokeAllSessionsHandler,
  revokeOtherSessionsHandler,
  revokeSessionHandler,
} from "../controllers/sessions.ts";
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
  enableDeviceApprovalHandler,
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
import { requireTurnstile } from "../../../middlewares/turnstile.ts";

export const authRouter: Router = Router();
const turnstile = requireTurnstile();

authRouter.post(
  "/sign-up",
  otpSendIpLimit,
  otpSendEmailLimit,
  turnstile,
  signUpHandler,
);
authRouter.post(
  "/sign-up/resend",
  otpSendIpLimit,
  otpSendEmailLimit,
  turnstile,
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
  turnstile,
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
  requireAuth({ allowPendingTwoFactor: true, allowPendingDeletion: true }),
  getSessionHandler,
);
authRouter.post(
  "/sign-out",
  requireAuth({ allowPendingTwoFactor: true, allowPendingDeletion: true }),
  signOutHandler,
);

// ─── Account ───

authRouter.delete(
  "/account",
  requireAuth(),
  twoFactorUserLimit,
  deleteAccountHandler,
);
authRouter.post(
  "/account/restore",
  requireAuth({ allowPendingDeletion: true }),
  twoFactorUserLimit,
  restoreAccountHandler,
);
authRouter.post(
  "/email/change/request",
  requireAuth(),
  twoFactorUserLimit,
  requestEmailChangeHandler,
  securityEventsHandler,
);
authRouter.post(
  "/email/change/confirm",
  requireAuth(),
  twoFactorUserLimit,
  confirmEmailChangeHandler,
);
// apiRateLimit already covers every /api route (app.ts).
authRouter.get("/security-events", requireAuth(), securityEventsHandler);

// ─── Sessions (fixed paths before /sessions/:id) ───

authRouter.get("/sessions", requireAuth(), listSessionsHandler);
authRouter.post(
  "/sessions/revoke-others",
  requireAuth(),
  twoFactorUserLimit,
  revokeOtherSessionsHandler,
);
authRouter.post(
  "/sessions/revoke-all",
  requireAuth(),
  twoFactorUserLimit,
  revokeAllSessionsHandler,
);
authRouter.delete(
  "/sessions/:id",
  requireAuth(),
  twoFactorUserLimit,
  revokeSessionHandler,
);

// ─── Devices ───

authRouter.get("/devices", requireAuth(), listDevicesHandler);
authRouter.patch("/devices/:id", requireAuth(), renameDeviceHandler);
authRouter.delete(
  "/devices/:id",
  requireAuth(),
  twoFactorUserLimit,
  removeDeviceHandler,
);

// ─── Two-factor ───

authRouter.post(
  "/two-factor/totp/setup",
  requireAuth({ allowPendingTwoFactor: true, allowPendingDeletion: true }),
  startTotpSetupHandler,
);
authRouter.post(
  "/two-factor/totp/confirm",
  requireAuth({ allowPendingTwoFactor: true, allowPendingDeletion: true }),
  twoFactorUserLimit,
  confirmTotpSetupHandler,
);
authRouter.post(
  "/two-factor/device-approval/enable",
  requireAuth({ allowPendingTwoFactor: true, allowPendingDeletion: true }),
  twoFactorUserLimit,
  enableDeviceApprovalHandler,
);
authRouter.post(
  "/two-factor/device-approval/status",
  deviceApprovalPollLimit,
  deviceApprovalStatusHandler,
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

// ─── Device approvals (trusted devices) ───

authRouter.get("/device-approvals", requireAuth(), listPendingApprovalsHandler);
authRouter.post(
  "/device-approvals/:id/approve",
  requireAuth(),
  twoFactorUserLimit,
  approveDeviceHandler,
);
authRouter.post(
  "/device-approvals/:id/deny",
  requireAuth(),
  twoFactorUserLimit,
  denyDeviceHandler,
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
  turnstile,
  passwordSignInHandler,
);
authRouter.post(
  "/password/reset/request",
  otpSendIpLimit,
  otpSendEmailLimit,
  turnstile,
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
