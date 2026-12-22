import { DEVICE_APPROVAL_POLICY } from "../config/auth-policy.ts";
import {
  asObject,
  parseUuidParam,
  readString,
  validationError,
  type ValidationIssue,
} from "./common.ts";

export function parseApprovalId(value: unknown): string {
  return parseUuidParam(value);
}

export function parseApprovalStatus(body: unknown): { pendingToken: string } {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const pendingToken = readString(source, "pendingToken", issues, {
    required: true,
    max: 128,
  });
  if (issues.length > 0 || !pendingToken) throw validationError(issues);
  return { pendingToken };
}

export function parseApproveRequest(body: unknown): { matchCode: number } {
  const source = asObject(body);
  const value = source.matchCode;
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < DEVICE_APPROVAL_POLICY.matchCodeMin ||
    value > DEVICE_APPROVAL_POLICY.matchCodeMax
  ) {
    throw validationError([
      {
        field: "matchCode",
        message: `Must be an integer from ${DEVICE_APPROVAL_POLICY.matchCodeMin} to ${DEVICE_APPROVAL_POLICY.matchCodeMax}`,
      },
    ]);
  }
  return { matchCode: value };
}
