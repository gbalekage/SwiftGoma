import type { Prisma } from "../../../generated/prisma/client.ts";
import { KycStatus, UserRole } from "../../../generated/prisma/enums.ts";
import { prisma } from "../../../lib/prisma.ts";
import { publicUrl } from "../../../lib/storage.ts";
import { userNotFound } from "../../auth/utils/account-errors.ts";

export const PROFILE_SELECT = {
  id: true,
  email: true,
  name: true,
  phone: true,
  phoneVerifiedAt: true,
  role: true,
  status: true,
  avatarKey: true,
  locale: true,
  createdAt: true,
  deletionScheduledAt: true,
  sellerProfile: {
    select: {
      businessType: true,
      legalName: true,
      kycStatus: true,
      kycSubmittedAt: true,
      kycReviewedAt: true,
    },
  },
  riderProfile: {
    select: {
      payoutPhone: true,
      payoutPhoneVerifiedAt: true,
      payoutOperator: true,
      vehicleType: true,
    },
  },
} as const satisfies Prisma.UserSelect;

export type ProfileRow = Prisma.UserGetPayload<{
  select: typeof PROFILE_SELECT;
}>;

type SellerProfileView = NonNullable<ProfileRow["sellerProfile"]>;
type RiderProfileView = NonNullable<ProfileRow["riderProfile"]>;

const EMPTY_SELLER_PROFILE: SellerProfileView = {
  businessType: null,
  legalName: null,
  kycStatus: KycStatus.not_started,
  kycSubmittedAt: null,
  kycReviewedAt: null,
};

const EMPTY_RIDER_PROFILE: RiderProfileView = {
  payoutPhone: null,
  payoutPhoneVerifiedAt: null,
  payoutOperator: null,
  vehicleType: null,
};

export function toProfile(row: ProfileRow) {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    phone: row.phone,
    phoneVerifiedAt: row.phoneVerifiedAt,
    role: row.role,
    status: row.status,
    avatarUrl: publicUrl(row.avatarKey),
    locale: row.locale,
    createdAt: row.createdAt,
    deletionScheduledAt: row.deletionScheduledAt,
    sellerProfile:
      row.role === UserRole.seller
        ? (row.sellerProfile ?? EMPTY_SELLER_PROFILE)
        : null,
    riderProfile:
      row.role === UserRole.rider
        ? (row.riderProfile ?? EMPTY_RIDER_PROFILE)
        : null,
  };
}

export type Profile = ReturnType<typeof toProfile>;

export async function getProfile(userId: string): Promise<Profile> {
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: PROFILE_SELECT,
  });
  if (!row) throw userNotFound();
  return toProfile(row);
}

export interface UpdateProfileInput {
  name?: string;
  locale?: string;
}

export async function updateProfile(
  userId: string,
  input: UpdateProfileInput,
): Promise<Profile> {
  const row = await prisma.user.update({
    where: { id: userId },
    data: input,
    select: PROFILE_SELECT,
  });
  return toProfile(row);
}
