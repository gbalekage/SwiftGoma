-- AlterTable
ALTER TABLE "oauth_accounts" ADD COLUMN     "email_verified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "key_version" SMALLINT NOT NULL DEFAULT 1,
ADD COLUMN     "last_used_at" TIMESTAMP(3),
ADD COLUMN     "refresh_token_encrypted" BYTEA;
