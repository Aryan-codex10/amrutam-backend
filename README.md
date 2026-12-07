# Amrutam Telemedicine Platform

Amrutam is a TypeScript and Node.js telemedicine REST API with a React demo
interface. It includes patient registration, doctor discovery, appointment
booking, clinician workflows, encrypted health data, MFA for privileged
accounts, audit events, and a PostgreSQL-backed service.

The project also includes a Docker Compose setup for local development and
synthetic demo data. The AWS Terraform files are reference infrastructure;
they are not deployed automatically.

## Local setup with Docker Compose

The commands below use PowerShell and assume that your terminal is open at the
repository root.

### 1. Install prerequisites

Install Docker Desktop and make sure its Docker Engine is running. Docker
Compose is included with current Docker Desktop versions.

Check that Docker is available:

```powershell
docker --version
docker compose version
```

### 2. Create the local environment file

Copy the example environment file to `.env`:

```powershell
Copy-Item .env.example .env
```

The example values are intended for local development with synthetic data.
They must not be used for production or real patient information. Keep the
encryption and lookup keys unchanged while using an existing database; changing
them can make encrypted data unreadable or prevent email lookups.

To review or edit the local configuration:

```powershell
notepad .env
```

### 3. Start the database and Redis

Start PostgreSQL and Redis in the background:

```powershell
docker compose up -d db redis
```

Confirm that the services are running and healthy:

```powershell
docker compose ps
```

### 4. Build the API container

Build the API image, which compiles the backend TypeScript code:

```powershell
docker compose build api
```

### 5. Initialize or migrate the local database

Run the development migration before starting the API. It creates the schema
for a new database, upgrades the earlier plaintext demo schema in place, and
restores required timestamp defaults. It does not delete the database volume.

```powershell
docker compose run --rm api node backend/dist/scripts/migrate-existing-demo-db.js
```

If you are upgrading an existing database, back it up first and use the exact
`PHI_ENCRYPTION_KEYS` and `EMAIL_LOOKUP_KEY` that were used with that data. The
migration cannot decrypt existing values without their original encryption
key.

### 6. Start the API and web interface

Start both application services:

```powershell
docker compose up -d api web
```

Check service status:

```powershell
docker compose ps
```

If a service does not start, inspect its logs:

```powershell
docker compose logs api
docker compose logs web
```

The local services are available at:

- Web interface: [http://localhost:3000](http://localhost:3000)
- API documentation: [http://localhost:8000/docs](http://localhost:8000/docs)
- Liveness check: [http://localhost:8000/health/live](http://localhost:8000/health/live)
- Readiness check: [http://localhost:8000/health/ready](http://localhost:8000/health/ready)

You can check the API health from PowerShell:

```powershell
Invoke-RestMethod http://localhost:8000/health/ready
```

### 7. Load synthetic demo data (optional)

With the API and database running, create the demo accounts and sample records:

```powershell
docker compose exec api node backend/dist/scripts/seed-demo.js --confirm
```

The seed adds 20 accounts: one admin, five doctors, and fourteen patients,
along with doctor profiles, availability, consultations, and prescriptions.
It is safe to rerun; it only adds missing demo records.

Find demo login details and MFA instructions in
[docs/demo-seed-accounts.md](docs/demo-seed-accounts.md). Seeded doctor and
admin accounts use deterministic MFA secrets for demonstration only. To print
a seeded doctor's current TOTP code:

```powershell
docker compose exec api node backend/dist/scripts/demo-totp.js doctor01.demo@example.com
```

To create a different initial admin account, add `ADMIN_EMAIL` and
`ADMIN_PASSWORD` to `.env`, then run:

```powershell
docker compose exec api node backend/dist/scripts/bootstrap-admin.js
```

Admin accounts must enroll in TOTP MFA through
`/api/v1/auth/mfa/setup` and `/api/v1/auth/mfa/verify` before using privileged
operations. Admins create clinician accounts through
`POST /api/v1/admin/doctors`.

### 8. Stop the local services

Stop and remove the containers while preserving the database volume:

```powershell
docker compose down
```

Start the services again later by repeating the database, migration (if
needed), and application startup commands above. Do not add `-v` to the
`docker compose down` command unless you intentionally want to delete the
database volume and its data.

## Local development and tests

Node.js 22.12 or later and npm 10 or later are required for running the
packages directly on the host. Docker Compose keeps the database and Redis on
a private network, so host-run backend code needs PostgreSQL and Redis that
are separately reachable from your machine.

Install backend dependencies:

```powershell
npm ci --prefix backend
```

Install frontend dependencies:

```powershell
npm ci --prefix frontend
```

Build the backend:

```powershell
npm --prefix backend run build
```

Build the frontend:

```powershell
npm --prefix frontend run build
```

Run backend unit and contract tests:

```powershell
npm --prefix backend test
```

For hot reload, first make sure a local PostgreSQL database has been migrated.
Set the connection strings in the PowerShell terminal where you will run the
backend. Replace the sample values if your local database uses different
credentials:

```powershell
$env:APP_ENV = "development"
$env:DATABASE_URL = "postgresql://amrutam:amrutam_dev_only@localhost:5432/amrutam"
$env:REDIS_URL = "redis://localhost:6379/0"
```

After building the backend, initialize or migrate the database using that
connection:

```powershell
npm --prefix backend run migrate:demo
```

Start the backend development server:

```powershell
npm --prefix backend run dev
```

In a second terminal, start the frontend development server. Its API proxy
defaults to `http://localhost:8000`:

```powershell
npm --prefix frontend run dev
```

Open [http://localhost:3000](http://localhost:3000) to use the hot-reloading
frontend. The REST integration tests run only when `TEST_DATABASE_URL` points
to a dedicated database whose name includes `test`. The following commands
start the isolated Compose test database and configure the test connection:

```powershell
docker compose --profile testing up -d test-db
docker compose --profile testing ps
$env:TEST_DATABASE_URL = "postgres://amrutam_test:test_only_local@localhost:5433/amrutam_test"
npm --prefix backend test
```

Wait until `test-db` reports healthy before running the tests. When finished,
remove the test-only environment variable and stop the test database:

```powershell
Remove-Item Env:TEST_DATABASE_URL
docker compose --profile testing stop test-db
```

The test database uses a container temporary filesystem. Integration tests do
not mount or modify the normal `pgdata` application volume.

## Existing local data and key rotation

The application database is stored in the Compose volume named `pgdata`.
Starting or stopping containers does not remove this volume. Preserve the
exact encryption and lookup keys that were active when its data was written.

To migrate an existing database from an earlier demo version, back it up,
stop the API, rebuild the image, run the migration, and restart the API and
web interface:

```powershell
docker compose stop api
docker compose build api
docker compose run --rm api node backend/dist/scripts/migrate-existing-demo-db.js
docker compose up -d api web
```

The migration is development-only and PostgreSQL-only. It encrypts legacy
plaintext email addresses, consultation reasons, and prescription bodies, and
rebuilds email lookup digests. It does not drop tables or volumes. It cannot
recover encrypted values if their original encryption key has been lost.

For local development key rotation, configure `PHI_ENCRYPTION_KEYS` with the
new key first and the existing key second, and set a new, separate
`EMAIL_LOOKUP_KEY`. Restart the API and then run:

```powershell
docker compose exec api node backend/dist/scripts/rotate-dev-keys.js
```

Keep old keys until backups and all database copies have been re-encrypted and
verified. Production key rotation requires reviewed migration procedures and
managed key custody.

For production, configure `JWT_SECRET`, `PHI_ENCRYPTION_KEYS`, and a separate
`EMAIL_LOOKUP_KEY` through a secret manager. Do not use the example database
password or the development encryption and lookup key fallbacks in production.

## Project documentation

- [API contract](api/openapi.yaml)
- [PostgreSQL schema](database/schema.sql)
- [Architecture and reliability](docs/architecture.md)
- [Security threat model](docs/security-threat-model.md)
- [Operations, API management, and delivery](docs/operations.md)
- [Five-minute demo script](docs/demo-script.md)
- [Demo credentials and MFA walkthrough](docs/demo-seed-accounts.md)
- [AWS Terraform reference](infra/README.md)

PostgreSQL is the source of truth. Sensitive fields use Fernet-compatible
encryption, while keyed HMAC digests support email equality lookup without
plaintext storage. Passwords use bcrypt, and JWTs are short-lived and signed
with HS256. Privileged actions require TOTP MFA, and replayed TOTP counters are
rejected. Booking uses database transactions, a locked availability row,
unique slot and idempotency constraints, and audit events. Authentication
endpoints use Redis-backed throttling with a bounded process-local fallback.
Logs avoid request bodies and redact bearer tokens.

Payments, third-party video and notification services, managed KMS integration,
refresh-token rotation, production migration orchestration, and CI deployment
are documented rollout extensions. This project includes no real patient data
or live service providers.
