\set ON_ERROR_STOP on

\prompt -s 'Enter a random E2E migrator password: ' e2e_migrator_password
\prompt -s 'Enter a random E2E application password: ' e2e_app_password

SELECT
  NOT EXISTS (
    SELECT 1
    FROM pg_roles
    WHERE rolname IN (
      'resto_projo_e2e_migrator',
      'resto_projo_e2e_app'
    )
  )
  AND NOT EXISTS (
    SELECT 1
    FROM pg_database
    WHERE datname = 'resto_projo_e2e'
  ) AS e2e_resources_available
\gset

\if :e2e_resources_available

CREATE ROLE resto_projo_e2e_migrator
WITH LOGIN PASSWORD :'e2e_migrator_password';

CREATE ROLE resto_projo_e2e_app
WITH LOGIN PASSWORD :'e2e_app_password';

CREATE DATABASE resto_projo_e2e
OWNER resto_projo_e2e_migrator;

GRANT CONNECT ON DATABASE resto_projo_e2e
TO resto_projo_e2e_app;

\connect resto_projo_e2e

GRANT USAGE ON SCHEMA public
TO resto_projo_e2e_app;

ALTER DEFAULT PRIVILEGES FOR ROLE resto_projo_e2e_migrator IN SCHEMA public
GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLES TO resto_projo_e2e_app;

ALTER DEFAULT PRIVILEGES FOR ROLE resto_projo_e2e_migrator IN SCHEMA public
GRANT USAGE, SELECT
ON SEQUENCES TO resto_projo_e2e_app;

\echo 'PASS: E2E roles and database provisioned.'
\echo 'PASS: Application role received restricted schema access.'

\else

\echo 'ERROR: An E2E database or role already exists.'
\echo 'No existing E2E resource was modified.'
\quit 3

\endif