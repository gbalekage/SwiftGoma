import type { User } from "../../generated/prisma/client.ts";

export {
  UserRole,
  UserStatus,
  TwoFactorMethod,
} from "../../generated/prisma/enums.ts";
export type { User };

export type PublicUser = Pick<
  User,
  | "id"
  | "email"
  | "emailVerifiedAt"
  | "phone"
  | "phoneVerifiedAt"
  | "name"
  | "role"
  | "status"
  | "twoFactorEnabled"
  | "twoFactorMethod"
  | "lastLoginAt"
  | "createdAt"
  | "deletionScheduledAt"
>;

export const PUBLIC_USER_SELECT = {
  id: true,
  email: true,
  emailVerifiedAt: true,
  phone: true,
  phoneVerifiedAt: true,
  name: true,
  role: true,
  status: true,
  twoFactorEnabled: true,
  twoFactorMethod: true,
  lastLoginAt: true,
  createdAt: true,
  deletionScheduledAt: true,
} as const satisfies Record<keyof PublicUser, true>;
