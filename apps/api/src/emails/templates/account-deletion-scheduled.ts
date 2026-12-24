import { formatFrenchDate } from "../format.ts";
import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface AccountDeletionScheduledData {
  name: string;
  deletionScheduledAt: string;
}

export function accountDeletionScheduledEmail(
  data: AccountDeletionScheduledData,
): RenderedEmail {
  const date = formatFrenchDate(data.deletionScheduledAt);
  const title = "La suppression de votre compte est programmée";
  return renderLayout(title, {
    preheader: `Votre compte SwiftGoma sera supprimé le ${date}.`,
    title,
    account: data.name,
    paragraphs: [
      `Vous avez demandé la suppression de votre compte SwiftGoma. Il sera supprimé définitivement le ${date}. Toutes vos sessions ont été fermées.`,
      "Reconnectez-vous avant cette date pour restaurer votre compte. Après cette date, vos informations de connexion seront effacées et le compte ne pourra plus être récupéré.",
    ],
    note: "Si vous n'êtes pas à l'origine de cette demande, reconnectez-vous pour restaurer votre compte et contactez immédiatement le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
