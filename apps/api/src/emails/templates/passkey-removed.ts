import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface PasskeyRemovedData {
  name: string;
  passkeyName: string;
}

export function passkeyRemovedEmail(data: PasskeyRemovedData): RenderedEmail {
  const title = "Une passkey a été supprimée de votre compte SwiftGoma";
  return renderLayout(title, {
    preheader: `La passkey « ${data.passkeyName} » ne peut plus servir à vous connecter.`,
    title,
    account: data.name,
    paragraphs: [
      `La passkey « ${data.passkeyName} » a été supprimée de votre compte SwiftGoma. Elle ne permet plus de vous connecter.`,
    ],
    note: "Si vous n'êtes pas à l'origine de cette suppression, contactez immédiatement le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
