import {
  asObject,
  parseUuidParam,
  readString,
  validationError,
  type StringRule,
  type ValidationIssue,
} from "./common.ts";

const DEVICE_NAME_RULE: StringRule = { required: true, min: 1, max: 50 };

export function parseDeviceId(value: unknown): string {
  return parseUuidParam(value);
}

export function parseDeviceRename(body: unknown): { name: string } {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const name = readString(source, "name", issues, DEVICE_NAME_RULE);
  if (issues.length > 0 || !name) throw validationError(issues);
  return { name };
}
