import {
  asObject,
  validationError,
  type ValidationIssue,
} from "../../auth/validations/common.ts";
import type { UpdateProfileInput } from "../services/profile.ts";
import { readName } from "./common.ts";

const ACCEPTED_LOCALE = "fr";

export function parseUpdateProfile(body: unknown): UpdateProfileInput {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const input: UpdateProfileInput = {};

  if (source.name !== undefined) {
    const name = readName(source, "name", issues, { required: true });
    if (name !== null) input.name = name;
  }

  if (source.locale !== undefined) {
    if (source.locale === ACCEPTED_LOCALE) input.locale = ACCEPTED_LOCALE;
    else issues.push({ field: "locale", message: "Must be fr" });
  }

  if (source.name === undefined && source.locale === undefined) {
    issues.push({ field: "body", message: "Provide name or locale" });
  }

  if (issues.length > 0) throw validationError(issues);
  return input;
}
