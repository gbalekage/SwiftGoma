import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface TwoFactorResetData {
  name: string;
}

export function twoFactorResetEmail(data: TwoFactorResetData): RenderedEmail {
  const title = "Votre double authentification a été réinitialisée";
  return renderLayout(title, {
    preheader: "Un administrateur a réinitialisé la double authentification de votre compte.",
    title,
    account: data.name,
    paragraphs: [
      "Un administrateur SwiftGoma a réinitialisé la double authentification de votre compte. Votre ancienne configuration et vos codes de secours ne fonctionnent plus, et toutes vos sessions ont été fermées.",
      "À votre prochaine connexion, configurez de nouveau la double authentification.",
    ],
    note: "Si vous n'avez pas demandé cette réinitialisation, contactez immédiatement le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
