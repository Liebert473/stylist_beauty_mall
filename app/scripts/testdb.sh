#!/bin/sh
# Rebuilds a throwaway local database with the schema and starting catalogue. Local only.
set -e
PG="${LOCAL_PG:-postgres://postgres:x@localhost:5433}"
case "$PG" in *localhost*|*127.0.0.1*) ;; *) echo "Refusing: not a local database"; exit 1;; esac
psql -q "$PG/postgres" -c "drop database if exists $1 with (force)" -c "create database $1"
DATABASE_URL="$PG/$1" node "$(dirname "$0")/migrate.mjs" --seed
