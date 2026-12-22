import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface AccountReactivatedData {
  name: string;
}

export function accountReactivatedEmail(data: AccountReactivatedData): RenderedEmail {
  const title = "Votre compte SwiftGoma a été réactivé";
  return renderLayout(title, {
    preheader: "Vous pouvez de nouveau vous connecter à SwiftGoma.",
    title,
    account: data.name,
    paragraphs: [
      "Votre compte SwiftGoma a été réactivé par l'équipe SwiftGoma. Vous pouvez de nouveau vous connecter.",
    ],
    note: "Si vous avez des questions, contactez le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
