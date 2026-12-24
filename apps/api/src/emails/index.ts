import type { RenderedEmail } from "./layout.ts";
import { adminWelcomeEmail } from "./templates/admin-welcome.ts";
import { newSignInEmail } from "./templates/new-sign-in.ts";
import { oauthLinkedEmail } from "./templates/oauth-linked.ts";
import { oauthUnlinkedEmail } from "./templates/oauth-unlinked.ts";
import { otpEmail } from "./templates/otp.ts";
import { recoveryCodeUsedEmail } from "./templates/recovery-code-used.ts";
import { twoFactorDisabledEmail } from "./templates/two-factor-disabled.ts";
import { twoFactorEnabledEmail } from "./templates/two-factor-enabled.ts";
import { twoFactorLockedEmail } from "./templates/two-factor-locked.ts";
import { passkeyAddedEmail } from "./templates/passkey-added.ts";
import { passkeyCounterAlertEmail } from "./templates/passkey-counter-alert.ts";
import { passkeyRemovedEmail } from "./templates/passkey-removed.ts";
import { passwordChangedEmail } from "./templates/password-changed.ts";
import { passwordLockedEmail } from "./templates/password-locked.ts";
import { deviceApprovalRequestedEmail } from "./templates/device-approval-requested.ts";
import { deviceRemovedEmail } from "./templates/device-removed.ts";
import { sessionsRevokedEmail } from "./templates/sessions-revoked.ts";
import { accountDeletedEmail } from "./templates/account-deleted.ts";
import { accountDeletionScheduledEmail } from "./templates/account-deletion-scheduled.ts";
import { accountReactivatedEmail } from "./templates/account-reactivated.ts";
import { accountRestoredEmail } from "./templates/account-restored.ts";
import { accountSuspendedEmail } from "./templates/account-suspended.ts";
import { avatarRemovedEmail } from "./templates/avatar-removed.ts";
import { emailChangedNewEmail } from "./templates/email-changed-new.ts";
import { emailChangedOldEmail } from "./templates/email-changed-old.ts";
import { twoFactorResetEmail } from "./templates/two-factor-reset.ts";

const templates = {
  "new-sign-in": newSignInEmail,
  otp: otpEmail,
  "two-factor-enabled": twoFactorEnabledEmail,
  "recovery-code-used": recoveryCodeUsedEmail,
  "two-factor-locked": twoFactorLockedEmail,
  "two-factor-disabled": twoFactorDisabledEmail,
  "admin-welcome": adminWelcomeEmail,
  "oauth-linked": oauthLinkedEmail,
  "oauth-unlinked": oauthUnlinkedEmail,
  "passkey-added": passkeyAddedEmail,
  "passkey-removed": passkeyRemovedEmail,
  "passkey-counter-alert": passkeyCounterAlertEmail,
  "password-changed": passwordChangedEmail,
  "password-locked": passwordLockedEmail,
  "sessions-revoked": sessionsRevokedEmail,
  "device-removed": deviceRemovedEmail,
  "device-approval-requested": deviceApprovalRequestedEmail,
  "account-deletion-scheduled": accountDeletionScheduledEmail,
  "account-restored": accountRestoredEmail,
  "account-deleted": accountDeletedEmail,
  "account-suspended": accountSuspendedEmail,
  "account-reactivated": accountReactivatedEmail,
  "avatar-removed": avatarRemovedEmail,
  "email-changed-old": emailChangedOldEmail,
  "email-changed-new": emailChangedNewEmail,
  "two-factor-reset": twoFactorResetEmail,
};

export type EmailTemplateName = keyof typeof templates;

export type EmailJob = {
  [K in EmailTemplateName]: {
    template: K;
    to: string;
    data: Parameters<(typeof templates)[K]>[0];
  };
}[EmailTemplateName];

export function renderEmail(job: EmailJob): RenderedEmail {
  const render = templates[job.template] as (data: unknown) => RenderedEmail;
  return render(job.data);
}

export type { RenderedEmail } from "./layout.ts";
