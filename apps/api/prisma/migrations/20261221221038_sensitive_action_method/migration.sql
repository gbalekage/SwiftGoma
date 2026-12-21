-- CreateEnum
CREATE TYPE "sensitive_action_method" AS ENUM ('passkey', 'sms');

-- AlterTable
ALTER TABLE "sensitive_action_confirmations" ADD COLUMN     "method" "sensitive_action_method" NOT NULL DEFAULT 'sms',
ADD COLUMN     "used_at" TIMESTAMP(3);
