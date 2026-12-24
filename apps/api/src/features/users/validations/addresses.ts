import {
  asObject,
  validationError,
  type ValidationIssue,
} from "../../auth/validations/common.ts";
import { GOMA_DELIVERY_ZONE } from "../config/users-policy.ts";
import type {
  CreateAddressInput,
  OptionalAddressFields,
  UpdateAddressInput,
} from "../services/addresses.ts";
import { addressOutsideZone } from "../utils/user-errors.ts";
import {
  readCoordinates,
  readDrcPhone,
  readName,
  readText,
  type Coordinates,
  type TextRule,
} from "./common.ts";

const LABEL_RULE: TextRule = { required: true, min: 1, max: 40 };
const REFERENCE_RULE: TextRule = { required: true, min: 3, max: 200 };
const QUARTER_RULE: TextRule = { min: 1, max: 60 };
const INSTRUCTIONS_RULE: TextRule = { min: 1, max: 200 };
const MAX_ACCURACY_M = 10_000;

function assertInsideZone({ latitude, longitude }: Coordinates): void {
  const inside =
    latitude >= GOMA_DELIVERY_ZONE.minLat &&
    latitude <= GOMA_DELIVERY_ZONE.maxLat &&
    longitude >= GOMA_DELIVERY_ZONE.minLng &&
    longitude <= GOMA_DELIVERY_ZONE.maxLng;
  if (!inside) throw addressOutsideZone();
}

function readAccuracy(
  source: Record<string, unknown>,
  issues: ValidationIssue[],
): number | null {
  const value = source.accuracyM;
  if (value === null) return null;
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > MAX_ACCURACY_M
  ) {
    issues.push({
      field: "accuracyM",
      message: `Must be an integer between 0 and ${MAX_ACCURACY_M}`,
    });
    return null;
  }
  return value;
}

function readOptionalFields(
  source: Record<string, unknown>,
  issues: ValidationIssue[],
): OptionalAddressFields {
  const fields: OptionalAddressFields = {};
  if (source.accuracyM !== undefined) {
    fields.accuracyM = readAccuracy(source, issues);
  }
  if (source.quarter !== undefined) {
    fields.quarter = readText(source, "quarter", issues, QUARTER_RULE);
  }
  if (source.contactName !== undefined) {
    fields.contactName = readName(source, "contactName", issues);
  }
  if (source.contactPhone !== undefined) {
    fields.contactPhone = readDrcPhone(source, "contactPhone", issues);
  }
  if (source.instructions !== undefined) {
    fields.instructions = readText(
      source,
      "instructions",
      issues,
      INSTRUCTIONS_RULE,
    );
  }
  if (source.isDefault !== undefined) {
    if (typeof source.isDefault === "boolean") {
      fields.isDefault = source.isDefault;
    } else {
      issues.push({ field: "isDefault", message: "Expected a boolean" });
    }
  }
  return fields;
}

export function parseCreateAddress(body: unknown): CreateAddressInput {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const label = readText(source, "label", issues, LABEL_RULE);
  const coordinates = readCoordinates(source, issues);
  const reference = readText(source, "reference", issues, REFERENCE_RULE);
  const optionalFields = readOptionalFields(source, issues);

  if (issues.length > 0 || !label || !coordinates || !reference) {
    throw validationError(issues);
  }
  assertInsideZone(coordinates);
  return { ...optionalFields, ...coordinates, label, reference };
}

export function parseUpdateAddress(body: unknown): UpdateAddressInput {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const input: UpdateAddressInput = readOptionalFields(source, issues);

  if (source.label !== undefined) {
    const label = readText(source, "label", issues, LABEL_RULE);
    if (label !== null) input.label = label;
  }
  if (source.reference !== undefined) {
    const reference = readText(source, "reference", issues, REFERENCE_RULE);
    if (reference !== null) input.reference = reference;
  }

  let coordinates: Coordinates | null = null;
  if (source.latitude !== undefined || source.longitude !== undefined) {
    coordinates = readCoordinates(source, issues);
  }

  if (
    issues.length === 0 &&
    coordinates === null &&
    Object.keys(input).length === 0
  ) {
    issues.push({ field: "body", message: "Provide at least one field" });
  }
  if (issues.length > 0) throw validationError(issues);

  if (coordinates) {
    assertInsideZone(coordinates);
    input.latitude = coordinates.latitude;
    input.longitude = coordinates.longitude;
  }
  return input;
}
