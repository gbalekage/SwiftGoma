import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface SessionsRevokedData {
  name: string;
  variant: "others" | "all";
  count: number;
}

export function sessionsRevokedEmail(data: SessionsRevokedData): RenderedEmail {
  const title =
    data.variant === "all"
      ? "Vous avez été déconnecté de tous vos appareils"
      : "Vous avez été déconnecté de vos autres appareils";
  const closed =
    data.count === 1
      ? "1 session a été fermée"
      : `${data.count} sessions ont été fermées`;

  return renderLayout(title, {
    preheader: `${closed} sur votre compte SwiftGoma.`,
    title,
    account: data.name,
    paragraphs: [
      data.variant === "all"
        ? `Toutes les sessions de votre compte SwiftGoma ont été fermées : ${closed}. Vous devrez vous reconnecter sur chaque appareil.`
        : `Toutes vos sessions, sauf celle que vous utilisiez, ont été fermées : ${closed}. Vous devrez vous reconnecter sur ces appareils.`,
    ],
    note: "Si vous n'êtes pas à l'origine de cette action, changez votre mot de passe si vous en avez un et contactez immédiatement le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
