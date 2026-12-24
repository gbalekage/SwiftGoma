-- CreateEnum
CREATE TYPE "kyc_status" AS ENUM ('not_started', 'submitted', 'in_review', 'more_info_requested', 'approved', 'rejected');

-- CreateEnum
CREATE TYPE "seller_business_type" AS ENUM ('individual', 'company');

-- CreateEnum
CREATE TYPE "mobile_money_operator" AS ENUM ('vodacom_mpesa', 'orange_money', 'airtel_money', 'africell_money');

-- CreateEnum
CREATE TYPE "rider_vehicle_type" AS ENUM ('motorcycle', 'bicycle', 'car', 'on_foot');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "avatar_key" TEXT,
ADD COLUMN     "locale" TEXT NOT NULL DEFAULT 'fr',
ADD COLUMN     "notification_preferences" JSONB NOT NULL DEFAULT '{}';

-- CreateTable
CREATE TABLE "user_addresses" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "accuracy_m" INTEGER,
    "reference" TEXT NOT NULL,
    "quarter" TEXT,
    "contact_name" TEXT,
    "contact_phone" TEXT,
    "instructions" TEXT,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seller_profiles" (
    "user_id" UUID NOT NULL,
    "legal_name" TEXT,
    "business_type" "seller_business_type",
    "rccm_number" TEXT,
    "kyc_status" "kyc_status" NOT NULL DEFAULT 'not_started',
    "kyc_submitted_at" TIMESTAMP(3),
    "kyc_reviewed_at" TIMESTAMP(3),
    "kyc_reviewed_by" UUID,
    "kyc_decision_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "seller_profiles_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "rider_profiles" (
    "user_id" UUID NOT NULL,
    "payout_phone" TEXT,
    "payout_phone_verified_at" TIMESTAMP(3),
    "payout_operator" "mobile_money_operator",
    "vehicle_type" "rider_vehicle_type",
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rider_profiles_pkey" PRIMARY KEY ("user_id")
);

-- CreateIndex
CREATE INDEX "user_addresses_user_id_created_at_idx" ON "user_addresses"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "seller_profiles_kyc_status_kyc_submitted_at_idx" ON "seller_profiles"("kyc_status", "kyc_submitted_at");

-- CreateIndex
CREATE INDEX "seller_profiles_kyc_reviewed_by_idx" ON "seller_profiles"("kyc_reviewed_by");

-- AddForeignKey
ALTER TABLE "user_addresses" ADD CONSTRAINT "user_addresses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_profiles" ADD CONSTRAINT "seller_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_profiles" ADD CONSTRAINT "seller_profiles_kyc_reviewed_by_fkey" FOREIGN KEY ("kyc_reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rider_profiles" ADD CONSTRAINT "rider_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Custom constraints (not expressible in schema.prisma) ───

-- users
ALTER TABLE "users"
  ADD CONSTRAINT "users_locale_chk"
    CHECK ("locale" IN ('fr', 'en')),
  ADD CONSTRAINT "users_avatar_key_chk"
    CHECK ("avatar_key" IS NULL OR "avatar_key" ~ '^avatars/[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$');

-- user_addresses: at most one default address per user
CREATE UNIQUE INDEX "user_addresses_one_default_idx" ON "user_addresses" ("user_id") WHERE "is_default";

ALTER TABLE "user_addresses"
  ADD CONSTRAINT "user_addresses_coords_chk"
    CHECK ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180),
  ADD CONSTRAINT "user_addresses_contact_phone_chk"
    CHECK ("contact_phone" IS NULL OR "contact_phone" ~ '^\+243[0-9]{9}$'),
  ADD CONSTRAINT "user_addresses_text_chk"
    CHECK (btrim("label") <> '' AND btrim("reference") <> ''),
  ADD CONSTRAINT "user_addresses_accuracy_chk"
    CHECK ("accuracy_m" IS NULL OR "accuracy_m" BETWEEN 0 AND 10000);

-- rider_profiles
ALTER TABLE "rider_profiles"
  ADD CONSTRAINT "rider_profiles_payout_phone_chk"
    CHECK ("payout_phone" IS NULL OR "payout_phone" ~ '^\+243[0-9]{9}$'),
  ADD CONSTRAINT "rider_profiles_payout_verified_chk"
    CHECK ("payout_phone_verified_at" IS NULL OR "payout_phone" IS NOT NULL);

-- seller_profiles
ALTER TABLE "seller_profiles"
  ADD CONSTRAINT "seller_profiles_reviewed_chk"
    CHECK ("kyc_status" NOT IN ('approved', 'rejected') OR "kyc_reviewed_at" IS NOT NULL),
  ADD CONSTRAINT "seller_profiles_submitted_chk"
    CHECK ("kyc_status" = 'not_started' OR "kyc_submitted_at" IS NOT NULL);