import { env, isProduction } from "../config/env.ts";
import { logger } from "./logger.ts";

const SEND_TIMEOUT_MS = 10_000;
const DRC_PHONE = /^243\d{9}$/;

export const DRC_PHONE_HINT =
  "Use a DRC number: +243 followed by 9 digits (or 0 followed by 9 digits)";

export class SmsError extends Error {
  readonly retryable: boolean;

  constructor(message: string, retryable: boolean, options?: ErrorOptions) {
    super(message, options);
    this.name = "SmsError";
    this.retryable = retryable;
  }
}

export function normalizePhone(input: string): string {
  let digits = input.replace(/[\s().-]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  else if (/^0\d{9}$/.test(digits)) digits = `243${digits.slice(1)}`;

  if (!DRC_PHONE.test(digits)) {
    throw new SmsError(`Invalid phone number. ${DRC_PHONE_HINT}`, false);
  }
  return digits;
}

function maskPhone(digits: string): string {
  return `${digits.slice(0, 3)}${"*".repeat(Math.max(digits.length - 6, 0))}${digits.slice(-3)}`;
}

const endpoint = env.INFOBIP_BASE_URL
  ? `https://${env.INFOBIP_BASE_URL.replace(/^https?:\/\//, "").replace(/\/+$/, "")}/sms/3/messages`
  : undefined;

interface InfobipStatus {
  groupName?: string;
  name?: string;
  description?: string;
}

interface InfobipResponse {
  bulkId?: string;
  messages?: { messageId?: string; status?: InfobipStatus }[];
  requestError?: { serviceException?: { messageId?: string; text?: string } };
  description?: string;
}

export async function sendSms(message: {
  to: string;
  text: string;
}): Promise<string | undefined> {
  const to = normalizePhone(message.to);

  if (!endpoint) {
    logger.info(
      { to, text: message.text },
      "SMS not send (Infobip not configured)",
    );
    return undefined;
  }

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `App ${env.INFOBIP_API_KEY}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        messages: [
          {
            sender: env.SMS_SENDER,
            destinations: [{ to }],
            content: { text: message.text },
          },
        ],
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch (err) {
    throw new SmsError("Infobip request failed", true, { cause: err });
  }

  const body = (await res.json().catch(() => undefined)) as
    | InfobipResponse
    | undefined;

  if (!res.ok) {
    const detail =
      body?.requestError?.serviceException?.text ??
      body?.description ??
      res.statusText;
    throw new SmsError(
      `Infobip error ${res.status}: ${detail}`,
      res.status === 429 || res.status >= 500,
    );
  }

  const result = body?.messages?.[0];
  const group = result?.status?.groupName;

  if (group === "REJECTED" || group === "UNDELIVERABLE") {
    throw new SmsError(
      `SMS ${group}: ${result?.status?.name ?? "unknown"} ${result?.status?.description ?? ""}`.trim(),
      false,
    );
  }

  logger.info(
    {
      messageId: result?.messageId,
      status: result?.status?.name,
      to: isProduction ? maskPhone(to) : to,
    },
    "SMS sent",
  );
  return result?.messageId;
}
