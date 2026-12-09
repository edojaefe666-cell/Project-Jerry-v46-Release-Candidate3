-- Foundational PostgreSQL schema for a new Jerry installation.
-- This migration intentionally creates only the original application tables.
-- Later numbered migrations add/reconcile their own feature-specific objects.
-- IF NOT EXISTS makes the bootstrap safe when these legacy tables already exist;
-- it does not attempt to repair an arbitrarily partial or drifted schema.

CREATE TABLE IF NOT EXISTS users (
  id serial PRIMARY KEY,
  uid text NOT NULL,
  email text NOT NULL,
  created_at timestamp DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS users_uid_unique
  ON users (uid);

CREATE TABLE IF NOT EXISTS workspaces (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id),
  state_json jsonb NOT NULL,
  updated_at timestamp DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS workspaces_user_id_unique
  ON workspaces (user_id);

CREATE TABLE IF NOT EXISTS ledger_transactions (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id),
  tx_ref text NOT NULL,
  timestamp text NOT NULL,
  tx_type text NOT NULL,
  asset text NOT NULL,
  network text NOT NULL,
  amount double precision NOT NULL,
  usd_value double precision,
  usd_valuation_at text,
  usd_valuation_source text,
  fee double precision NOT NULL,
  counterparty text NOT NULL,
  status text NOT NULL,
  note text NOT NULL,
  tx_hash text,
  is_verified_on_chain boolean DEFAULT false,
  confirmation_depth integer,
  verified_block_height integer,
  verified_block_hash text,
  created_at timestamp DEFAULT now()
);

CREATE TABLE IF NOT EXISTS daily_summary_reports (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id),
  report_date text NOT NULL,
  headline text NOT NULL,
  summary_text text NOT NULL,
  daily_profit_usd double precision NOT NULL,
  active_tasks_count integer NOT NULL,
  insights_count integer NOT NULL,
  chart_data_json jsonb NOT NULL,
  created_at timestamp DEFAULT now()
);
