const NODE_ENVS = ["development", "test", "production"] as const;

const errors: string[] = [];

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

export const env = Object.freeze({
  NODE_ENV: readEnum("NODE_ENV", NODE_ENVS, "development"),
  PORT: readInt("PORT", 4000),
  SENTRY_DSN: readString("SENTRY_DSN", ""),
});

if (errors.length > 0) {
  throw new Error(`Invalid environment variables:\n- ${errors.join("\n- ")}`);
}

export const isProduction = env.NODE_ENV === "production";
