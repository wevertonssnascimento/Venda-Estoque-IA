CREATE TABLE IF NOT EXISTS estoque_users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE NOT NULL, password_hash text NOT NULL, active boolean NOT NULL DEFAULT true);
CREATE TABLE IF NOT EXISTS estoque_sessions(token text PRIMARY KEY, user_id uuid REFERENCES estoque_users(id), expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS estoque_limits(bucket text PRIMARY KEY, attempts integer NOT NULL, expires_at timestamptz NOT NULL);CREATE TABLE IF NOT EXISTS estoque_inventory(
  user_id uuid PRIMARY KEY REFERENCES estoque_users(id),
  revision integer NOT NULL CHECK (revision > 0),
  data jsonb NOT NULL,
  catalog jsonb NOT NULL,
  last_sku bigint NOT NULL CHECK (last_sku >= 0)
);
CREATE TABLE IF NOT EXISTS estoque_invoice_files(
  user_id uuid NOT NULL REFERENCES estoque_users(id),
  invoice_key text NOT NULL,
  file_type text NOT NULL CHECK (file_type IN ('xml','jpg')),
  content bytea NOT NULL CHECK (octet_length(content) <= 2000000),
  PRIMARY KEY(user_id, invoice_key)
);

ALTER TABLE estoque_users
  ADD COLUMN IF NOT EXISTS invite_token text,
  ADD COLUMN IF NOT EXISTS invite_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS invited_at timestamptz,
  ADD COLUMN IF NOT EXISTS activated_at timestamptz,
  ADD COLUMN IF NOT EXISTS sale_ref text;
CREATE UNIQUE INDEX IF NOT EXISTS estoque_users_invite_token_idx ON estoque_users(invite_token) WHERE invite_token IS NOT NULL;

ALTER TABLE estoque_users ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;

ALTER TABLE estoque_users ADD COLUMN IF NOT EXISTS owner_id uuid REFERENCES estoque_users(id), ADD COLUMN IF NOT EXISTS operator_name text;
CREATE INDEX IF NOT EXISTS estoque_users_owner_idx ON estoque_users(owner_id) WHERE owner_id IS NOT NULL;

ALTER TABLE estoque_users ADD COLUMN IF NOT EXISTS operator_slot smallint CHECK (operator_slot BETWEEN 1 AND 4);
CREATE UNIQUE INDEX IF NOT EXISTS estoque_users_active_slot_idx ON estoque_users(owner_id,operator_slot) WHERE owner_id IS NOT NULL AND active;

ALTER TABLE estoque_users
  ADD COLUMN IF NOT EXISTS mp_subscription_id text,
  ADD COLUMN IF NOT EXISTS mp_subscription_status text,
  ADD COLUMN IF NOT EXISTS mp_subscription_link text,
  ADD COLUMN IF NOT EXISTS mp_subscription_updated_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS estoque_users_mp_subscription_idx ON estoque_users(mp_subscription_id) WHERE mp_subscription_id IS NOT NULL;
