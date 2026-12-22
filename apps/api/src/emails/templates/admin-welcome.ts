import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface AdminWelcomeData {
  name: string;
  adminUrl: string;
}

export function adminWelcomeEmail(data: AdminWelcomeData): RenderedEmail {
  return renderLayout("Votre compte administrateur SwiftGoma", {
    preheader: "Un compte administrateur SwiftGoma a été créé pour vous.",
    title: "Votre compte administrateur SwiftGoma",
    account: data.name,
    paragraphs: [
      `Un compte administrateur SwiftGoma a été créé pour vous. Pour vous connecter, rendez-vous sur ${data.adminUrl} et saisissez votre adresse e-mail : vous recevrez un code de connexion par e-mail. À votre première connexion, activez la double authentification avec une application d'authentification.`,
    ],
    note: "Si vous ne vous attendiez pas à ce compte, contactez immédiatement le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail parce qu'un compte administrateur SwiftGoma a été créé à votre adresse.",
  });
}
