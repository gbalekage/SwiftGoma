import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface TwoFactorLockedData {
  name: string;
  lockMinutes: number;
}

export function twoFactorLockedEmail(data: TwoFactorLockedData): RenderedEmail {
  return renderLayout("Double authentification temporairement bloquée", {
    preheader: `Trop de codes incorrects : la double authentification est bloquée pendant ${data.lockMinutes} minutes.`,
    title: "Double authentification temporairement bloquée",
    account: data.name,
    paragraphs: [
      `Plusieurs codes de double authentification incorrects ont été saisis pour votre compte SwiftGoma. Par sécurité, la vérification est bloquée pendant ${data.lockMinutes} minutes.`,
      "Si c'était vous, patientez puis réessayez avec le code affiché dans votre application d'authentification.",
    ],
    note: "Si ce n'était pas vous, quelqu'un a réussi à recevoir un code de connexion envoyé à votre adresse e-mail : changez le mot de passe de votre boîte e-mail et contactez le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
