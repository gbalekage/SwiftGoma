import { escapeHtml, safeUrl } from "./escape.ts";

const LOGO_URL = "https://cdn.swiftgoma.com/logo-black.png";
const TERMS_URL = "https://swiftgoma.com/legal/terms";
const PRIVACY_URL = "https://swiftgoma.com/legal/privacy";
const ADDRESS =
  "RDC, Goma, Nord-Kivu, C.Goma, Q.Kyeshero, Rue Zangi BUTONDO 234";

const FONT =
  "'Geist', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

const MONO_FONT =
  "'Geist Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";

const BLACK = "#0a0a0a";
const GRAY = "#525252";
const LIGHT_GRAY = "#737373";
const BORDER = "#e5e5e5";

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export interface EmailLayout {
  preheader: string;
  title: string;
  account?: string;
  paragraphs: string[];
  button?: { label: string; url: string };
  code?: string;
  note?: string;
  reason: string;
}

export function renderLayout(
  subject: string,
  layout: EmailLayout,
): RenderedEmail {
  const year = new Date().getFullYear();
  const buttonUrl = layout.button ? safeUrl(layout.button.url) : undefined;

  const account = layout.account
    ? `<p style="margin:0 0 24px;font-size:14px;line-height:20px;color:${GRAY};">${escapeHtml(layout.account)}</p>`
    : "";

  const paragraphs = layout.paragraphs
    .map(
      (text) =>
        `<p style="margin:0 0 16px;font-size:14px;line-height:22px;color:${BLACK};">${escapeHtml(text)}</p>`,
    )
    .join("");

  const button =
    layout.button && buttonUrl
      ? `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:24px auto;">
          <tr>
            <td style="background:${BLACK};border-radius:999px;">
              <a href="${escapeHtml(buttonUrl)}" target="_blank" style="display:inline-block;padding:12px 28px;font-family:${FONT};font-size:14px;font-weight:500;line-height:20px;color:#ffffff;text-decoration:none;border-radius:999px;">${escapeHtml(layout.button.label)}</a>
            </td>
          </tr>
        </table>`
      : "";

  const code = layout.code
    ? `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:24px auto 8px;">
          <tr>
            <td style="background:#f5f5f5;border:1px solid ${BORDER};border-radius:8px;padding:16px 28px;">
              <span style="font-family:${MONO_FONT};font-size:32px;line-height:40px;font-weight:600;letter-spacing:8px;color:${BLACK};-webkit-user-select:all;user-select:all;">${escapeHtml(layout.code)}</span>
            </td>
          </tr>
        </table>
        <p style="margin:0 0 24px;font-size:12px;line-height:18px;color:${LIGHT_GRAY};">Double-cliquez sur le code (ou appuyez longuement sur mobile) pour le copier.</p>`
    : "";

  const note = layout.note
    ? `<p style="margin:0;font-size:12px;line-height:18px;color:${GRAY};">${escapeHtml(layout.note)}</p>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(subject)}</title>
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@600&display=swap" rel="stylesheet">
</head>
<body style="margin:0;padding:0;background:#ffffff;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(layout.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;">
  <tr>
    <td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
        <tr>
          <td style="border:1px solid ${BORDER};border-radius:8px;padding:40px 32px;text-align:center;font-family:${FONT};color:${BLACK};">
            <img src="${LOGO_URL}" width="48" height="43" alt="SwiftGoma" style="display:block;margin:0 auto 24px;border:0;outline:none;">
            <h1 style="margin:0 0 12px;font-family:${FONT};font-size:24px;line-height:32px;font-weight:500;color:${BLACK};">${escapeHtml(layout.title)}</h1>
            ${account}
            <hr style="border:0;border-top:1px solid ${BORDER};margin:0 0 24px;">
            ${paragraphs}
            ${code}
            ${button}
            ${note}
          </td>
        </tr>
        <tr>
          <td style="padding:24px 16px 0;text-align:center;font-family:${FONT};font-size:12px;line-height:18px;color:${LIGHT_GRAY};">
            <p style="margin:0 0 8px;">${escapeHtml(layout.reason)}</p>
            <p style="margin:0 0 8px;">&copy; ${year} SwiftGoma &middot; ${escapeHtml(ADDRESS)}</p>
            <p style="margin:0;">
              <a href="${TERMS_URL}" target="_blank" style="color:${LIGHT_GRAY};text-decoration:underline;">Conditions d'utilisation</a>
              &middot;
              <a href="${PRIVACY_URL}" target="_blank" style="color:${LIGHT_GRAY};text-decoration:underline;">Politique de confidentialité</a>
            </p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

  const text = [
    layout.title,
    layout.account,
    ...layout.paragraphs,
    layout.code ? `Votre code : ${layout.code}` : undefined,
    layout.button && buttonUrl
      ? `${layout.button.label} : ${buttonUrl}`
      : undefined,
    layout.note,
    "---",
    layout.reason,
    `© ${year} SwiftGoma · ${ADDRESS}`,
    `Conditions d'utilisation : ${TERMS_URL}`,
    `Politique de confidentialité : ${PRIVACY_URL}`,
  ]
    .filter((line): line is string => Boolean(line))
    .join("\n\n");

  return { subject, html, text };
}
