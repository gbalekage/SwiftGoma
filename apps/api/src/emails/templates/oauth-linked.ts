import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface OAuthLinkedData {
  name: string;
  provider: string;
}

export function oauthLinkedEmail(data: OAuthLinkedData): RenderedEmail {
  const title = `${data.provider} a été lié à votre compte SwiftGoma`;
  return renderLayout(title, {
    preheader: `Vous pouvez maintenant vous connecter à SwiftGoma avec ${data.provider}.`,
    title,
    account: data.name,
    paragraphs: [
      `Votre compte ${data.provider} est maintenant lié à votre compte SwiftGoma. Vous pouvez l'utiliser pour vous connecter.`,
      "Vous pouvez retirer cette liaison à tout moment depuis les paramètres de votre compte.",
    ],
    note: "Si vous n'êtes pas à l'origine de cette liaison, retirez-la depuis vos paramètres et contactez immédiatement le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
