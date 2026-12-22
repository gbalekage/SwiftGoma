import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface PasswordLockedData {
  name: string;
  lockMinutes: number;
}

export function passwordLockedEmail(data: PasswordLockedData): RenderedEmail {
  const title =
    "Plusieurs tentatives de connexion ont échoué sur votre compte SwiftGoma";
  return renderLayout(title, {
    preheader: `La connexion par mot de passe est bloquée pendant ${data.lockMinutes} minutes.`,
    title,
    account: data.name,
    paragraphs: [
      `Plusieurs mots de passe incorrects ont été saisis pour votre compte SwiftGoma. Par sécurité, la connexion par mot de passe est bloquée pendant ${data.lockMinutes} minutes.`,
      "Vous pouvez toujours vous connecter avec un code reçu par e-mail.",
    ],
    note: "Si ce n'était pas vous, réinitialisez votre mot de passe et contactez le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail pour être informé des événements de sécurité concernant votre compte SwiftGoma.",
  });
}
