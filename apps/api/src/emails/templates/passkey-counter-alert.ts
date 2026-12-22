import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface PasskeyCounterAlertData {
  name: string;
  passkeyName: string;
}

export function passkeyCounterAlertEmail(
  data: PasskeyCounterAlertData,
): RenderedEmail {
  const title = "Nous avons bloqué une connexion avec une de vos passkeys";
  return renderLayout(title, {
    preheader: `Une connexion avec la passkey « ${data.passkeyName} » a été refusée.`,
    title,
    account: data.name,
    paragraphs: [
      `Nous avons refusé une connexion avec la passkey « ${data.passkeyName} », car elle a peut-être été copiée.`,
      "Par précaution, supprimez cette passkey depuis les paramètres de votre compte, puis ajoutez-en une nouvelle.",
    ],
    note: "Si ce n'était pas vous, supprimez cette passkey et contactez immédiatement le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail pour être informé des événements de sécurité concernant votre compte SwiftGoma.",
  });
}
