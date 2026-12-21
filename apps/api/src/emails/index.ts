import type { RenderedEmail } from "./layout.ts";
import { newSignInEmail } from "./templates/new-sign-in.ts";
import { otpEmail } from "./templates/otp.ts";

const templates = {
  "new-sign-in": newSignInEmail,
  otp: otpEmail,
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
