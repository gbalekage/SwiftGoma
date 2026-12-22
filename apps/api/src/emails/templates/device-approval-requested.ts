import { deviceLabel } from "../device-platform.ts";
import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface DeviceApprovalRequestedData {
  name: string;
  platform: string;
  deviceName: string | null;
  expiresInMinutes: number;
}

export function deviceApprovalRequestedEmail(
  data: DeviceApprovalRequestedData,
): RenderedEmail {
  const title =
    "Quelqu'un essaie de se connecter à votre compte sur un nouvel appareil";
  const device = deviceLabel(data.deviceName, data.platform);
  return renderLayout(title, {
    preheader: `Nouvelle connexion à approuver : ${device}.`,
    title,
    account: data.name,
    paragraphs: [
      `Une connexion à votre compte SwiftGoma est en attente sur l'appareil ${device}.`,
      `Ouvrez l'app SwiftGoma sur un téléphone de confiance pour approuver ou refuser cette connexion. La demande expire dans ${data.expiresInMinutes} minutes.`,
    ],
    note: "Si ce n'était pas vous, refusez dans l'app et ne donnez jamais le code à 2 chiffres à quelqu'un.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
