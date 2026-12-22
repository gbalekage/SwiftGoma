import { parseUuidParam } from "./common.ts";

export function parseSessionId(value: unknown): string {
  return parseUuidParam(value);
}
