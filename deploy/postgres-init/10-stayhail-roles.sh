#!/bin/sh
# Runs once, on the first start of an empty data volume (official postgres image).
# Creates the RLS roles, the owner/app logins and the StayHail database.
set -eu
psql -v ON_ERROR_STOP=1 --username postgres --dbname postgres \
  -v owner_pw="$DB_OWNER_PASSWORD" -v app_pw="$DB_APP_PASSWORD" -v db="$DB_NAME" <<'SQL'
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role stayhail_owner login password :'owner_pw' nosuperuser nocreaterole nocreatedb;
create role stayhail_app login password :'app_pw' nosuperuser nocreaterole nocreatedb noinherit;
grant anon, authenticated to stayhail_app with inherit false, set true;
create database :"db" owner stayhail_owner encoding 'UTF8' template template0;
revoke all on database :"db" from public;
grant connect on database :"db" to stayhail_app;
SQL
