import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface AccountRestoredData {
  name: string;
}

export function accountRestoredEmail(data: AccountRestoredData): RenderedEmail {
  const title = "Votre compte SwiftGoma a été restauré";
  return renderLayout(title, {
    preheader: "La suppression programmée de votre compte a été annulée.",
    title,
    account: data.name,
    paragraphs: [
      "La suppression programmée de votre compte SwiftGoma a été annulée. Votre compte reste actif et vous pouvez l'utiliser normalement.",
    ],
    note: "Si vous n'êtes pas à l'origine de cette action, changez votre mot de passe si vous en avez un et contactez immédiatement le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
