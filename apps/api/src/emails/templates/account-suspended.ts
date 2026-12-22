import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface AccountSuspendedData {
  name: string;
}

export function accountSuspendedEmail(data: AccountSuspendedData): RenderedEmail {
  const title = "Votre compte SwiftGoma a été suspendu";
  return renderLayout(title, {
    preheader: "Votre compte SwiftGoma a été suspendu.",
    title,
    account: data.name,
    paragraphs: [
      "Votre compte SwiftGoma a été suspendu par l'équipe SwiftGoma. Toutes vos sessions ont été fermées et vous ne pouvez plus vous connecter pour le moment.",
    ],
    note: "Pour en savoir plus, contactez le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
