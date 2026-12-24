import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface AvatarRemovedData {
  name: string;
}

export function avatarRemovedEmail(data: AvatarRemovedData): RenderedEmail {
  const title = "Votre photo de profil a été retirée";
  return renderLayout(title, {
    preheader: "Elle ne respectait pas les règles de SwiftGoma.",
    title,
    account: data.name,
    paragraphs: [
      "Elle ne respectait pas les règles de SwiftGoma. Vous pouvez en ajouter une nouvelle depuis votre profil.",
    ],
    note: "Pour toute question, contactez le support.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
