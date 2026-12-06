#!/bin/sh
# Container entrypoint: applies the pending migrations as the owner of the
# tables (DATABASE_URL), then starts the command it was given (the server).
# If the migrations fail the container exits and the app does not start.
set -eu

if [ -z "${DATABASE_URL:-}" ]; then
  echo "docker-entrypoint: DATABASE_URL (the owner role) is required to apply the migrations" >&2
  exit 1
fi

./node_modules/.bin/prisma migrate deploy
# The server never uses the owner role (it bypasses the forced RLS): do not
# hand its credentials to a process that could leak its environment.
unset DATABASE_URL
exec "$@"
