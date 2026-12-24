import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface AccountDeletedData {
  name: string;
}

export function accountDeletedEmail(data: AccountDeletedData): RenderedEmail {
  const title = "Votre compte SwiftGoma a été supprimé";
  return renderLayout(title, {
    preheader: "Votre compte SwiftGoma a été supprimé définitivement.",
    title,
    account: data.name,
    paragraphs: [
      "Votre compte SwiftGoma a été supprimé. Vos informations de connexion ont été effacées et vous ne pouvez plus vous connecter avec ce compte.",
      "Vous pouvez créer un nouveau compte à tout moment avec cette adresse e-mail.",
    ],
    note: "Si vous n'êtes pas à l'origine de cette suppression, contactez le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
