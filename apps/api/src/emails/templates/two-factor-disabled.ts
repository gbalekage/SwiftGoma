import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface TwoFactorDisabledData {
  name: string;
}

export function twoFactorDisabledEmail(
  data: TwoFactorDisabledData,
): RenderedEmail {
  return renderLayout("Double authentification désactivée", {
    preheader:
      "La double authentification a été désactivée sur votre compte SwiftGoma.",
    title: "Double authentification désactivée",
    account: data.name,
    paragraphs: [
      "La double authentification a été désactivée sur votre compte SwiftGoma. Vos codes de secours ne sont plus valables.",
      "Vous pouvez la réactiver à tout moment depuis les paramètres de sécurité de votre compte.",
    ],
    note: "Par sécurité, vos autres sessions ont été déconnectées. Si vous n'êtes pas à l'origine de ce changement, contactez immédiatement le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
