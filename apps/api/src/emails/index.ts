import type { RenderedEmail } from "./layout.ts";
import { newSignInEmail } from "./templates/new-sign-in.ts";
import { otpEmail } from "./templates/otp.ts";
import { recoveryCodeUsedEmail } from "./templates/recovery-code-used.ts";
import { twoFactorDisabledEmail } from "./templates/two-factor-disabled.ts";
import { twoFactorEnabledEmail } from "./templates/two-factor-enabled.ts";
import { twoFactorLockedEmail } from "./templates/two-factor-locked.ts";

const templates = {
  "new-sign-in": newSignInEmail,
  otp: otpEmail,
  "two-factor-enabled": twoFactorEnabledEmail,
  "recovery-code-used": recoveryCodeUsedEmail,
  "two-factor-locked": twoFactorLockedEmail,
  "two-factor-disabled": twoFactorDisabledEmail,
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
