-- Creates the database of an environment with its two roles. Run once, as a
-- superuser, before the first migration:
--
--   psql "$SUPERUSER_URL" -v ON_ERROR_STOP=1 \
--     -v database=alfoli -v owner=alfoli_owner -v owner_password=... \
--     -v app=alfoli_app -v app_password=... -f scripts/db/provision-roles.sql
--
-- owner: owns the tables and applies the migrations (DATABASE_URL).
-- app:   the role the app connects with (DATABASE_URL_APP). It owns nothing,
--        so forced RLS always applies to it. It gets SELECT, INSERT, UPDATE
--        and DELETE on every table the owner creates; a migration that needs
--        less (an append-only table) revokes it there.

CREATE ROLE :"owner" LOGIN PASSWORD :'owner_password';
CREATE ROLE :"app" LOGIN PASSWORD :'app_password';
CREATE DATABASE :"database" OWNER :"owner";

\connect :"database"

GRANT USAGE ON SCHEMA public TO :"app";
ALTER DEFAULT PRIVILEGES FOR ROLE :"owner" IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO :"app";
ALTER DEFAULT PRIVILEGES FOR ROLE :"owner" IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO :"app";
