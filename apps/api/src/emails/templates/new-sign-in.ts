import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface NewSignInData {
  name: string;
  device: string;
  activityUrl: string;
}

export function newSignInEmail(data: NewSignInData): RenderedEmail {
  return renderLayout(`Nouvelle connexion sur ${data.device}`, {
    preheader: `Nouvelle connexion à votre compte SwiftGoma sur ${data.device}.`,
    title: `Nouvelle connexion sur ${data.device}`,
    account: data.name,
    paragraphs: [
      `Nous avons détecté une nouvelle connexion à votre compte SwiftGoma depuis un appareil ${data.device}. Si c'était vous, vous n'avez rien à faire. Sinon, nous allons vous aider à sécuriser votre compte.`,
    ],
    button: { label: "Vérifier l'activité", url: data.activityUrl },
    note: "Vous pouvez aussi consulter l'activité de sécurité dans les paramètres de votre compte.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
