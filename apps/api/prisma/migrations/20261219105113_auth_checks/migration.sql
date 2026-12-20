-- ─── Custom CHECK constraints (not expressible in schema.prisma) ───

-- users
ALTER TABLE "users"
  ADD CONSTRAINT "users_email_normalized_chk"
    CHECK ("email" = lower(btrim("email")) AND "email" <> ''),
  ADD CONSTRAINT "users_phone_e164_chk"
    CHECK ("phone" IS NULL OR "phone" ~ '^\+[1-9][0-9]{6,14}$'),
  ADD CONSTRAINT "users_phone_verified_needs_phone_chk"
    CHECK ("phone_verified_at" IS NULL OR "phone" IS NOT NULL),
  ADD CONSTRAINT "users_phone_required_for_role_chk"
    CHECK ("role" NOT IN ('seller', 'rider') OR "phone" IS NOT NULL OR "status" = 'deleted'),
  ADD CONSTRAINT "users_deleted_consistency_chk"
    CHECK (("status" = 'deleted') = ("deleted_at" IS NOT NULL)),
  ADD CONSTRAINT "users_two_factor_consistency_chk"
    CHECK ("two_factor_enabled" = ("two_factor_method" IS NOT NULL)),
  ADD CONSTRAINT "users_device_approval_role_chk"
    CHECK ("two_factor_method" IS DISTINCT FROM 'device_approval' OR "role" IN ('buyer', 'rider'));

-- oauth_accounts
ALTER TABLE "oauth_accounts"
  ADD CONSTRAINT "oauth_accounts_email_normalized_chk"
    CHECK ("email" IS NULL OR "email" = lower(btrim("email"))),
  ADD CONSTRAINT "oauth_accounts_provider_user_id_chk"
    CHECK ("provider_user_id" <> '');

-- passkeys
ALTER TABLE "passkeys"
  ADD CONSTRAINT "passkeys_sign_count_chk" CHECK ("sign_count" BETWEEN 0 AND 4294967295),
  ADD CONSTRAINT "passkeys_credential_id_length_chk"
    CHECK (octet_length("credential_id") BETWEEN 1 AND 1023);

-- totp_secrets
ALTER TABLE "totp_secrets"
  ADD CONSTRAINT "totp_secrets_last_used_step_chk"
    CHECK ("last_used_step" IS NULL OR "last_used_step" >= 0);

-- devices
ALTER TABLE "devices"
  ADD CONSTRAINT "devices_trusted_at_chk"
    CHECK ("status" <> 'trusted' OR "trusted_at" IS NOT NULL),
  ADD CONSTRAINT "devices_revoked_at_chk"
    CHECK ("status" <> 'revoked' OR "revoked_at" IS NOT NULL),
  ADD CONSTRAINT "devices_not_self_trusted_chk"
    CHECK ("trusted_by_device_id" IS NULL OR "trusted_by_device_id" <> "id"),
  ADD CONSTRAINT "devices_key_hash_format_chk"
    CHECK ("key_hash" ~ '^[0-9a-f]{64}$');

-- device_approval_requests
ALTER TABLE "device_approval_requests"
  ADD CONSTRAINT "device_approval_requests_decided_chk"
    CHECK ("status" NOT IN ('approved', 'denied') OR "decided_at" IS NOT NULL),
  ADD CONSTRAINT "device_approval_requests_pending_chk"
    CHECK ("status" <> 'pending' OR "decided_at" IS NULL),
  ADD CONSTRAINT "device_approval_requests_not_self_chk"
    CHECK ("decided_by_device_id" IS NULL OR "decided_by_device_id" <> "requesting_device_id"),
  ADD CONSTRAINT "device_approval_requests_expiry_chk"
    CHECK ("expires_at" > "created_at");

-- sessions
ALTER TABLE "sessions"
  ADD CONSTRAINT "sessions_token_hash_format_chk"
    CHECK ("token_hash" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "sessions_expiry_order_chk"
    CHECK ("expires_at" <= "absolute_expires_at" AND "absolute_expires_at" > "created_at");

-- auth_events
ALTER TABLE "auth_events"
  ADD CONSTRAINT "auth_events_type_format_chk"
    CHECK ("type" ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'),
  ADD CONSTRAINT "auth_events_metadata_object_chk"
    CHECK (jsonb_typeof("metadata") = 'object');

-- rider_invitations
ALTER TABLE "rider_invitations"
  ADD CONSTRAINT "rider_invitations_phone_e164_chk"
    CHECK ("phone" IS NULL OR "phone" ~ '^\+[1-9][0-9]{6,14}$'),
  ADD CONSTRAINT "rider_invitations_used_consistency_chk"
    CHECK (("status" = 'used') = ("used_at" IS NOT NULL)),
  ADD CONSTRAINT "rider_invitations_expiry_chk"
    CHECK ("expires_at" > "created_at");

-- sensitive_action_confirmations
ALTER TABLE "sensitive_action_confirmations"
  ADD CONSTRAINT "sensitive_action_confirmations_reference_chk"
    CHECK ("reference_id" <> '');