import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface TwoFactorEnabledData {
  name: string;
  method?: "totp" | "device_approval";
}

export function twoFactorEnabledEmail(
  data: TwoFactorEnabledData,
): RenderedEmail {
  const deviceApproval = data.method === "device_approval";
  return renderLayout("Double authentification activée", {
    preheader:
      "La double authentification est maintenant active sur votre compte SwiftGoma.",
    title: "Double authentification activée",
    account: data.name,
    paragraphs: deviceApproval
      ? [
          "La double authentification est maintenant active sur votre compte SwiftGoma. Chaque connexion sur un nouvel appareil devra être approuvée depuis un téléphone de confiance.",
          "Gardez vos codes de secours en lieu sûr : ils vous permettent de vous connecter si vous n'avez plus accès à un téléphone de confiance.",
        ]
      : [
          "La double authentification est maintenant active sur votre compte SwiftGoma. À chaque connexion, nous vous demanderons un code de votre application d'authentification.",
          "Gardez vos codes de secours en lieu sûr : ils vous permettent de vous connecter si vous perdez l'accès à votre application.",
        ],
    note: "Par sécurité, vos autres sessions ont été déconnectées. Si vous n'êtes pas à l'origine de cette activation, contactez immédiatement le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
