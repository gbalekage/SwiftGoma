/*
  Warnings:

  - Added the required column `match_code` to the `device_approval_requests` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "device_approval_requests" ADD COLUMN     "match_code" SMALLINT NOT NULL;

-- CreateIndex
CREATE INDEX "device_approval_requests_user_id_status_expires_at_idx" ON "device_approval_requests"("user_id", "status", "expires_at");

-- ─── Ajouts manuels ───
ALTER TABLE "users" DROP CONSTRAINT "users_phone_required_for_role_chk";

ALTER TABLE "device_approval_requests" ADD CONSTRAINT "device_approval_requests_match_code_chk" CHECK ("match_code" BETWEEN 10 AND 99);
