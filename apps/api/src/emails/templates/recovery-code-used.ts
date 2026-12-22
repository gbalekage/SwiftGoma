import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface RecoveryCodeUsedData {
  name: string;
  remaining: number;
  low: boolean;
}

function remainingSentence(remaining: number): string {
  if (remaining === 0) return "Vous n'avez plus aucun code de secours.";
  if (remaining === 1) return "Il vous reste 1 code de secours.";
  return `Il vous reste ${remaining} codes de secours.`;
}

export function recoveryCodeUsedEmail(
  data: RecoveryCodeUsedData,
): RenderedEmail {
  const paragraphs = [
    "Un code de secours vient d'être utilisé pour vous connecter à votre compte SwiftGoma.",
    remainingSentence(data.remaining),
  ];
  if (data.low) {
    paragraphs.push(
      "Générez de nouveaux codes depuis les paramètres de sécurité de votre compte pour ne pas risquer de perdre l'accès.",
    );
  }

  return renderLayout("Un code de secours a été utilisé", {
    preheader: `Un code de secours a été utilisé. ${remainingSentence(data.remaining)}`,
    title: "Un code de secours a été utilisé",
    account: data.name,
    paragraphs,
    note: "Si vous n'êtes pas à l'origine de cette connexion, quelqu'un a peut-être accès à votre e-mail et à vos codes de secours : sécurisez votre boîte e-mail et contactez immédiatement le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
