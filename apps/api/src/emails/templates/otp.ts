import { renderLayout, type RenderedEmail } from "../layout.ts";

export type OtpPurpose =
  | "sign-in"
  | "email-verification"
  | "password-reset"
  | "email-change";

const COPY: Record<OtpPurpose, { title: string; intro: string }> = {
  "sign-in": {
    title: "Votre code de connexion",
    intro: "Utilisez ce code pour vous connecter à votre compte SwiftGoma.",
  },
  "email-verification": {
    title: "Vérifiez votre adresse e-mail",
    intro:
      "Utilisez ce code pour confirmer votre adresse e-mail sur SwiftGoma.",
  },
  "password-reset": {
    title: "Réinitialisez votre mot de passe",
    intro:
      "Utilisez ce code pour choisir un nouveau mot de passe pour votre compte SwiftGoma.",
  },
  "email-change": {
    title: "Confirmez votre nouvelle adresse e-mail",
    intro:
      "Utilisez ce code pour confirmer votre nouvelle adresse e-mail sur SwiftGoma.",
  },
};

export interface OtpEmailData {
  name: string;
  code: string;
  purpose: OtpPurpose;
  expiresInMinutes: number;
}

export function otpEmail(data: OtpEmailData): RenderedEmail {
  const copy = COPY[data.purpose];

  return renderLayout(`${data.code} est votre code SwiftGoma`, {
    preheader: `${copy.intro} Il expire dans ${data.expiresInMinutes} minutes.`,
    title: copy.title,
    account: data.name,
    paragraphs: [copy.intro],
    code: data.code,
    note: `Ce code expire dans ${data.expiresInMinutes} minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail : votre compte reste protégé. Ne communiquez jamais ce code, l'équipe SwiftGoma ne vous le demandera jamais.`,
    reason:
      "Vous recevez cet e-mail car un code a été demandé pour votre compte SwiftGoma.",
  });
}
