import { deviceLabel } from "../device-platform.ts";
import { renderLayout, type RenderedEmail } from "../layout.ts";

export interface DeviceRemovedData {
  name: string;
  deviceName: string | null;
  platform: string;
}

export function deviceRemovedEmail(data: DeviceRemovedData): RenderedEmail {
  const title = "Un appareil a été retiré de votre compte SwiftGoma";
  const device = deviceLabel(data.deviceName, data.platform);
  return renderLayout(title, {
    preheader: `L'appareil ${device} n'a plus accès à votre compte.`,
    title,
    account: data.name,
    paragraphs: [
      `L'appareil ${device} a été retiré de votre compte SwiftGoma. Ses sessions ont été fermées et il devra se reconnecter pour accéder à nouveau au compte.`,
    ],
    note: "Si vous n'êtes pas à l'origine de cette action, contactez immédiatement le support SwiftGoma.",
    reason:
      "Vous recevez cet e-mail pour être informé des changements importants concernant votre compte SwiftGoma.",
  });
}
