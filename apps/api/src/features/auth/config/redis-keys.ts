import type { OtpTarget, WebAuthnCeremony } from "../types.ts";
import { OTP_POLICY } from "./auth-policy.ts";

export const authRedisKeys = {
  otp: (target: OtpTarget, subject: string) =>
    `auth:otp:${target.channel}:${target.purpose}:${subject}`,
  otpCooldown: (target: OtpTarget, subject: string) =>
    `auth:otp-cooldown:${target.channel}:${target.purpose}:${subject}`,
  actionSubject: (userId: string, referenceId: string) =>
    `${userId}:${referenceId}`,
  webauthnChallenge: (ceremony: WebAuthnCeremony, challengeId: string) =>
    `auth:webauthn:${ceremony}:${challengeId}`,
  pendingTwoFactor: (tokenHash: string) => `auth:2fa-pending:${tokenHash}`,
  twoFactorFailures: (userId: string) => `auth:2fa-fail:${userId}`,
  twoFactorLock: (userId: string) => `auth:2fa-lock:${userId}`,
  session: (tokenHash: string) => `auth:session:${tokenHash}`,
  sessionTouch: (sessionId: string) => `auth:session-touch:${sessionId}`,
  signUp: (subject: string) => `auth:sign-up:${subject}`,
  oauthNonce: (hash: string) => `auth:oauth-nonce:${hash}`,
  reauth: (sessionId: string) => `auth:reauth:${sessionId}`,
  passwordSignInFailures: (subject: string) => `auth:pw-fail:${subject}`,
  passwordSignInLock: (subject: string) => `auth:pw-lock:${subject}`,
  passwordUserFailures: (userId: string) => `auth:pw-user-fail:${userId}`,
  passwordUserLock: (userId: string) => `auth:pw-user-lock:${userId}`,
  emailChange: (userId: string) => `auth:email-change:${userId}`,
} as const;

export const AUTH_REDIS_TTL_SECONDS = {
  otpEmail: OTP_POLICY.emailTtlSeconds,
  otpSms: OTP_POLICY.smsTtlSeconds,
  otpCooldown: OTP_POLICY.resendCooldownSeconds,
  webauthnChallenge: 5 * 60,
  pendingTwoFactor: 10 * 60,
  sessionCache: 5 * 60,
  sessionTouch: 5 * 60,
} as const;

export const AUTH_RATE_LIMITERS = {
  otpSendIp: "auth-otp-send-ip",
  otpSendSubject: "auth-otp-send-subject",
  smsDailySubject: "auth-sms-daily",
  loginIp: "auth-login-ip",
  loginSubject: "auth-login-subject",
  twoFactorUser: "auth-2fa-user",
  riderInvitationIp: "auth-rider-invite-ip",
  adminUser: "admin-user",
  apiUser: "api-user",
  deviceApprovalPoll: "auth-device-approval-poll",
  profileWrite: "users-profile-write",
  avatarUpload: "users-avatar-upload",
} as const;
