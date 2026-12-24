import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface EmailChangedNewData {
  name: string;
}

export function emailChangedNewEmail(data: EmailChangedNewData): RenderedEmail {
  const title = "Votre nouvelle adresse e-mail est confirmée";
  return renderLayout(title, {
    preheader: "Cette adresse est désormais celle de votre compte SwiftGoma.",
    title,
    account: data.name,
    paragraphs: [
      "Cette adresse e-mail est désormais celle de votre compte SwiftGoma. Utilisez-la pour vous connecter.",
    ],
    note: "Par sécurité, vos autres sessions ont été fermées. Si vous n'êtes pas à l'origine de ce changement, contactez immédiatement le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
