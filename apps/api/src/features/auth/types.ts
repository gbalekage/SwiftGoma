import type { OtpPurpose as EmailOtpPurpose } from "../../emails/send-otp.ts";
import type {
  AuthMethod,
  SensitiveAction,
  SessionKind,
  UserRole,
  UserStatus,
} from "../../generated/prisma/enums.ts";
import type { SmsOtpPurpose } from "../../sms/otp.ts";

export {
  AuthMethod,
  DeviceApprovalStatus,
  DevicePlatform,
  DeviceStatus,
  DeviceTrustMethod,
  OAuthProvider,
  PasskeyDeviceType,
  RiderInvitationStatus,
  SensitiveAction,
  SessionKind,
  ShopMemberRole,
  ShopRiderStatus,
} from "../../generated/prisma/enums.ts";

export type {
  AuthEvent,
  Device,
  DeviceApprovalRequest,
  OAuthAccount,
  Passkey,
  RecoveryCode,
  RiderInvitation,
  SensitiveActionConfirmation,
  Session,
  TotpSecret,
} from "../../generated/prisma/client.ts";

export type { EmailOtpPurpose, SmsOtpPurpose };

export type OtpTarget =
  | { channel: "email"; purpose: EmailOtpPurpose }
  | { channel: "sms"; purpose: SmsOtpPurpose };

export type OtpChannel = OtpTarget["channel"];

export type AuthClient = "seller" | "admin" | "mobile";

export type OtpIntent = "sign-up";

export type PasskeyTransport =
  | "ble"
  | "hybrid"
  | "internal"
  | "nfc"
  | "smart-card"
  | "usb";

export type WebAuthnCeremony = "registration" | "authentication" | "reauth";

export type WebAuthnPurpose = "reauth" | "confirm";

export type SecondFactor = "totp" | "device_approval" | "recovery_code";

export type AuthEventType =
  | "account.created"
  | "account.suspended"
  | "account.reactivated"
  | "account.deleted"
  | "account.deletion_scheduled"
  | "account.restored"
  | "email.change_requested"
  | "email.changed"
  | "login.succeeded"
  | "login.failed"
  | "session.logout"
  | "otp.sent"
  | "otp.failed"
  | "otp.locked"
  | "email.verified"
  | "phone.verified"
  | "password.changed"
  | "password.reset_requested"
  | "password.reset_completed"
  | "password.locked"
  | "passkey.registered"
  | "passkey.removed"
  | "passkey.renamed"
  | "passkey.counter_error"
  | "reauth.succeeded"
  | "oauth.linked"
  | "oauth.unlinked"
  | "two_factor.setup_started"
  | "two_factor.enabled"
  | "two_factor.disabled"
  | "two_factor.succeeded"
  | "two_factor.failed"
  | "two_factor.locked"
  | "two_factor.reset"
  | "recovery_codes.generated"
  | "recovery_code.used"
  | "device.created"
  | "device.trusted"
  | "device.revoked"
  | "device.renamed"
  | "device_approval.requested"
  | "device_approval.approved"
  | "device_approval.denied"
  | "device_approval.expired"
  | "session.revoked"
  | "sensitive_action.confirmed"
  | "sensitive_action.failed"
  | "rider_invitation.created"
  | "rider_invitation.used"
  | "rider_invitation.revoked";

export type SessionRevokeReason =
  | "logout"
  | "logout_all"
  | "password_changed"
  | "device_revoked"
  | "two_factor_enabled"
  | "two_factor_disabled"
  | "two_factor_reset"
  | "account_suspended"
  | "account_deleted"
  | "account_deletion_scheduled"
  | "email_changed"
  | "admin";

// ─── Redis payloads ───

export interface OtpRecord {
  codeHash: string;
  attempts: number;
  userId?: string;
  referenceId?: string;
  intent?: OtpIntent;
  createdAt: number;
}

export type OtpRecordHash = { [K in keyof OtpRecord]: string };

export interface WebAuthnChallengeRecord {
  ceremony: WebAuthnCeremony;
  challenge: string;
  userId: string | null;
  sessionId: string | null;
  purpose: WebAuthnPurpose | null;
  action: SensitiveAction | null;
  referenceId: string | null;
  createdAt: number;
}

export interface PendingTwoFactorRecord {
  userId: string;
  deviceId: string;
  sessionKind: SessionKind;
  primaryMethod: AuthMethod;
  allowedFactors: readonly SecondFactor[];
  approvalRequestId: string | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: number;
}

export interface CachedSession {
  sessionId: string;
  userId: string;
  deviceId: string;
  role: UserRole;
  userStatus: UserStatus;
  kind: SessionKind;
  twoFactorVerifiedAt: number | null;
  expiresAt: number;
  absoluteExpiresAt: number;
  createdAt: number;
  deletionScheduledAt: number | null;
}

export interface AuthContext {
  userId: string;
  role: UserRole;
  sessionId: string;
  deviceId: string;
  kind: SessionKind;
  client: AuthClient;
  twoFactorSatisfied: boolean;
  sessionCreatedAt: number;
  deletionScheduledAt: number | null;
}
