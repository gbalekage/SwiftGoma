import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface OAuthUnlinkedData {
  name: string;
  provider: string;
}

export function oauthUnlinkedEmail(data: OAuthUnlinkedData): RenderedEmail {
  const title = `${data.provider} a été retiré de votre compte SwiftGoma`;
  return renderLayout(title, {
    preheader: `Vous ne pouvez plus vous connecter à SwiftGoma avec ${data.provider}.`,
    title,
    account: data.name,
    paragraphs: [
      `Votre compte ${data.provider} n'est plus lié à votre compte SwiftGoma. Vous ne pouvez plus l'utiliser pour vous connecter.`,
      "Vous pouvez toujours vous connecter avec un code reçu par e-mail.",
    ],
    note: "Si vous n'êtes pas à l'origine de ce changement, contactez immédiatement le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
