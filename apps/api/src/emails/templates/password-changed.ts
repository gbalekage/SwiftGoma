import { renderLayout, type RenderedEmail } from "../layout.ts";

export type PasswordChange = "set" | "changed" | "removed" | "reset";

export interface PasswordChangedData {
  name: string;
  change: PasswordChange;
}

const COPY: Record<PasswordChange, { title: string; paragraphs: string[] }> = {
  set: {
    title: "Un mot de passe a été ajouté à votre compte SwiftGoma",
    paragraphs: [
      "Un mot de passe a été ajouté à votre compte SwiftGoma. Vous pouvez maintenant l'utiliser pour vous connecter.",
      "La connexion par code reçu par e-mail reste toujours disponible.",
    ],
  },
  changed: {
    title: "Le mot de passe de votre compte SwiftGoma a été modifié",
    paragraphs: [
      "Le mot de passe de votre compte SwiftGoma vient d'être modifié.",
      "Par sécurité, vos autres appareils ont été déconnectés.",
    ],
  },
  removed: {
    title: "Le mot de passe de votre compte SwiftGoma a été supprimé",
    paragraphs: [
      "Le mot de passe de votre compte SwiftGoma a été supprimé. Il ne permet plus de vous connecter.",
      "Vous pouvez toujours vous connecter avec un code reçu par e-mail.",
    ],
  },
  reset: {
    title: "Le mot de passe de votre compte SwiftGoma a été réinitialisé",
    paragraphs: [
      "Le mot de passe de votre compte SwiftGoma vient d'être réinitialisé.",
      "Par sécurité, tous vos appareils ont été déconnectés. Reconnectez-vous avec votre nouveau mot de passe.",
    ],
  },
};

export function passwordChangedEmail(data: PasswordChangedData): RenderedEmail {
  const copy = COPY[data.change];
  return renderLayout(copy.title, {
    preheader: copy.paragraphs[0]!,
    title: copy.title,
    account: data.name,
    paragraphs: copy.paragraphs,
    note: "Si ce n'était pas vous, réinitialisez votre mot de passe et contactez immédiatement le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
