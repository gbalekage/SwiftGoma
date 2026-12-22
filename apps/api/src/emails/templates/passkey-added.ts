import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface PasskeyAddedData {
  name: string;
  passkeyName: string;
}

export function passkeyAddedEmail(data: PasskeyAddedData): RenderedEmail {
  const title = "Une passkey a été ajoutée à votre compte SwiftGoma";
  return renderLayout(title, {
    preheader: `La passkey « ${data.passkeyName} » peut maintenant servir à vous connecter.`,
    title,
    account: data.name,
    paragraphs: [
      `La passkey « ${data.passkeyName} » a été ajoutée à votre compte SwiftGoma. Vous pouvez l'utiliser pour vous connecter sans code.`,
      "Vous pouvez la renommer ou la supprimer à tout moment depuis les paramètres de votre compte.",
    ],
    note: "Si vous n'êtes pas à l'origine de cet ajout, supprimez cette passkey depuis vos paramètres et contactez immédiatement le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
