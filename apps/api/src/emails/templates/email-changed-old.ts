import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface EmailChangedOldData {
  name: string;
  newEmail: string;
}

export function emailChangedOldEmail(data: EmailChangedOldData): RenderedEmail {
  const title = "L'adresse e-mail de votre compte a été modifiée";
  return renderLayout(title, {
    preheader: `La nouvelle adresse de votre compte SwiftGoma est ${data.newEmail}.`,
    title,
    account: data.name,
    paragraphs: [
      `L'adresse e-mail de votre compte SwiftGoma a été remplacée par ${data.newEmail}. Cette adresse-ci ne permet plus de vous connecter, et nos e-mails seront désormais envoyés à la nouvelle adresse.`,
    ],
    note: "Si ce n'est pas vous, contactez immédiatement le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
