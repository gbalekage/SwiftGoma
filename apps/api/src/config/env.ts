const NODE_ENVS = ["development", "test", "production"] as const;
const LOG_LEVELS = [
  "fatal",
  "error",
  "warn",
  "info",
  "debug",
  "trace",
  "silent",
] as const;

const errors: string[] = [];
const isProductionEnv = process.env.NODE_ENV?.trim() === "production";

function readString(name: string, fallback?: string): string {
  const value = process.env[name]?.trim();
  if (value) return value;
  if (fallback !== undefined) return fallback;
  errors.push(`${name} is required`);
  return "";
}

function readInt(name: string, fallback?: number): number {
  const raw = readString(
    name,
    fallback === undefined ? undefined : String(fallback),
  );
  const value = Number(raw);
  if (raw !== "" && !Number.isInteger(value)) {
    errors.push(`${name} must be an integer (got "${raw}")`);
  }
  return value;
}

function readEnum<T extends string>(
  name: string,
  allowed: readonly T[],
  fallback?: T,
): T {
  const raw = readString(name, fallback);
  if (raw !== "" && !(allowed as readonly string[]).includes(raw)) {
    errors.push(`${name} must be one of: ${allowed.join(", ")} (got "${raw}")`);
  }
  return raw as T;
}

function readList(name: string, fallback: string[] = []): string[] {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export const env = Object.freeze({
  NODE_ENV: readEnum("NODE_ENV", NODE_ENVS, "development"),
  PORT: readInt("PORT", 4000),
  LOG_LEVEL: readEnum("LOG_LEVEL", LOG_LEVELS, "info"),
  TRUST_PROXY: readInt("TRUST_PROXY", 0),
  CORS_ORIGINS: readList("CORS_ORIGINS"),
  SENTRY_DSN: readString("SENTRY_DSN", ""),
  REDIS_URL: readString("REDIS_URL"),
  DATABASE_URL: readString("DATABASE_URL"),
  DATABASE_POOL_MAX: readInt("DATABASE_POOL_MAX", 10),
  SMTP_HOST: readString("SMTP_HOST", isProductionEnv ? undefined : ""),
  SMTP_PORT: readInt("SMTP_PORT", 465),
  SMTP_USER: readString("SMTP_USER", isProductionEnv ? undefined : ""),
  SMTP_PASS: readString("SMTP_PASS", isProductionEnv ? undefined : ""),
  EMAIL_FROM: readString("EMAIL_FROM", "SwiftGoma <no-reply@swiftgoma.com>"),
  EMAIL_REPLY_TO: readString("EMAIL_REPLY_TO", ""),
  INFOBIP_BASE_URL: readString(
    "INFOBIP_BASE_URL",
    isProductionEnv ? undefined : "",
  ),
  INFOBIP_API_KEY: readString(
    "INFOBIP_API_KEY",
    isProductionEnv ? undefined : "",
  ),
  SMS_SENDER: readString("SMS_SENDER", "SwiftGoma"),
  AUTH_HMAC_SECRET: readString("AUTH_HMAC_SECRET"),
  WEB_SELLER_ORIGINS: readList("WEB_SELLER_ORIGINS"),
  WEB_ADMIN_ORIGINS: readList("WEB_ADMIN_ORIGINS"),
  AUTH_ENCRYPTION_KEY: readString("AUTH_ENCRYPTION_KEY"),
  GOOGLE_CLIENT_IDS: readList("GOOGLE_CLIENT_IDS"),
  APPLE_CLIENT_IDS: readList("APPLE_CLIENT_IDS"),
  APPLE_TEAM_ID: readString("APPLE_TEAM_ID", ""),
  APPLE_KEY_ID: readString("APPLE_KEY_ID", ""),
  APPLE_PRIVATE_KEY: readString("APPLE_PRIVATE_KEY", "").replace(/\\n/g, "\n"),
  WEBAUTHN_RP_ID: readString("WEBAUTHN_RP_ID", ""),
  WEBAUTHN_ORIGINS: readList("WEBAUTHN_ORIGINS"),
  TURNSTILE_SECRET_KEY: readString("TURNSTILE_SECRET_KEY", ""),
});

if (env.INFOBIP_BASE_URL && !env.INFOBIP_API_KEY) {
  errors.push("INFOBIP_API_KEY is required when INFOBIP_BASE_URL is set");
}

if (env.AUTH_HMAC_SECRET && env.AUTH_HMAC_SECRET.length < 32) {
  errors.push("AUTH_HMAC_SECRET must be at least 32 characters");
}

if (
  env.AUTH_ENCRYPTION_KEY &&
  Buffer.from(env.AUTH_ENCRYPTION_KEY, "base64url").length !== 32
) {
  errors.push("AUTH_ENCRYPTION_KEY must be 32 bytes encoded in base64url");
}

for (const origin of [...env.WEB_SELLER_ORIGINS, ...env.WEB_ADMIN_ORIGINS]) {
  if (!env.CORS_ORIGINS.includes(origin)) {
    errors.push(`Web origin ${origin} must also be listed in CORS_ORIGINS`);
  }
}

const ANDROID_ORIGIN_PREFIX = "android:apk-key-hash:";

if (Boolean(env.WEBAUTHN_RP_ID) !== env.WEBAUTHN_ORIGINS.length > 0) {
  errors.push("WEBAUTHN_RP_ID and WEBAUTHN_ORIGINS must be set together");
}

for (const origin of env.WEBAUTHN_ORIGINS) {
  if (origin.startsWith(ANDROID_ORIGIN_PREFIX)) {
    if (origin.length === ANDROID_ORIGIN_PREFIX.length) {
      errors.push(`WebAuthn origin ${origin} is missing the APK key hash`);
    }
    continue;
  }
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    errors.push(`WebAuthn origin ${origin} is not a valid URL`);
    continue;
  }
  if (url.origin !== origin) {
    errors.push(
      `WebAuthn origin ${origin} must be an origin only (no path, no trailing slash)`,
    );
    continue;
  }
  const isLocalhost = url.hostname === "localhost";
  if (url.protocol !== "https:" && !(isLocalhost && url.protocol === "http:")) {
    errors.push(
      `WebAuthn origin ${origin} must use https (http only for localhost)`,
    );
  }
  const rpId = env.WEBAUTHN_RP_ID;
  if (rpId && url.hostname !== rpId && !url.hostname.endsWith(`.${rpId}`)) {
    errors.push(
      `WebAuthn origin ${origin} must be ${rpId} or a subdomain of it`,
    );
  }
}

if (errors.length > 0) {
  throw new Error(`Invalid environment variables:\n- ${errors.join("\n- ")}`);
}

export const isProduction = env.NODE_ENV === "production";

// Logged by index.ts: env.ts cannot import the logger, which imports env.ts.
export function productionEnvWarnings(): string[] {
  if (!isProduction) return [];
  const warnings: string[] = [];
  if (!env.TURNSTILE_SECRET_KEY) {
    warnings.push(
      "TURNSTILE_SECRET_KEY is empty: Turnstile is disabled on web sign-in and sign-up routes",
    );
  }
  if (env.TRUST_PROXY === 0) {
    warnings.push(
      "TRUST_PROXY is 0: behind a proxy, req.ip is the proxy address (rate limits, logs and Turnstile use it)",
    );
  }
  return warnings;
}
