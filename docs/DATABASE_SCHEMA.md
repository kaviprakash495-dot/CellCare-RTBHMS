# CellCare Database Schema & Reliability Guide

Database Engine: **PostgreSQL 17** (`rtbhms_db`), managed via SQLAlchemy ORM (`src/database/models/`) and idempotent schema initialization (`python -m src.database.init_db`).

## 1. Tables & Columns

### `dealerships`
| Column | Type | Constraints |
|---|---|---|
| `id` | `SERIAL` | Primary Key, Indexed |
| `name` | `VARCHAR(140)` | Not Null |
| `code` | `VARCHAR(50)` | Unique, Not Null, Indexed |
| `location` | `VARCHAR(140)` | Nullable |
| `created_at` | `TIMESTAMPTZ` | Default `now()`, Not Null |

### `users`
| Column | Type | Constraints |
|---|---|---|
| `id` | `SERIAL` | Primary Key, Indexed |
| `full_name` | `VARCHAR(120)` | Not Null |
| `email` | `VARCHAR(255)` | Unique, Not Null, Indexed |
| `password_hash` | `VARCHAR(255)` | Not Null (Argon2id) |
| `role` | `VARCHAR(32)` | Not Null (`owner` or `dealership`) |
| `primary_vehicle_id` | `INTEGER` | FK -> `vehicles.id`, Nullable |
| `dealership_id` | `INTEGER` | FK -> `dealerships.id`, Nullable |
| `created_at` | `TIMESTAMPTZ` | Default `now()`, Not Null |

### `user_sessions`
| Column | Type | Constraints |
|---|---|---|
| `id` | `SERIAL` | Primary Key, Indexed |
| `token` | `VARCHAR(128)` | Unique, Not Null, Indexed (SHA-256 hex digest of Bearer token) |
| `user_id` | `INTEGER` | FK -> `users.id` (`ON DELETE CASCADE`), Not Null |
| `expires_at` | `TIMESTAMPTZ` | Not Null, Indexed (`ix_user_sessions_expires_at`) |
| `created_at` | `TIMESTAMPTZ` | Default `now()`, Not Null |

### `vehicles`
| Column | Type | Constraints |
|---|---|---|
| `id` | `SERIAL` | Primary Key, Indexed |
| `manufacturer` | `VARCHAR(100)` | Not Null |
| `model` | `VARCHAR(100)` | Not Null |
| `battery_capacity_kwh` | `FLOAT` | Not Null |
| `registration_number` | `VARCHAR(50)` | Unique, Nullable |
| `owner_user_id` | `INTEGER` | FK -> `users.id`, Nullable, Indexed (`ix_vehicles_owner_user_id`) |
| `dealership_id` | `INTEGER` | FK -> `dealerships.id`, Nullable, Indexed (`ix_vehicles_dealership_id`) |
| `created_at` | `TIMESTAMPTZ` | Default `now()` |

### `battery_telemetry`
| Column | Type | Constraints |
|---|---|---|
| `id` | `SERIAL` | Primary Key, Indexed |
| `vehicle_id` | `INTEGER` | FK -> `vehicles.id`, Not Null |
| `voltage_v` | `FLOAT` | Nullable |
| `current_a` | `FLOAT` | Nullable |
| `temperature_c` | `FLOAT` | Nullable |
| `soc_percentage` | `FLOAT` | Nullable |
| `discharge_capacity_ah` | `FLOAT` | Nullable |
| `cycle_count` | `INTEGER` | Nullable |
| `recorded_at` | `TIMESTAMPTZ` | Default `now()`, Not Null |
| *(Composite Index)* | `ix_battery_telemetry_vehicle_time` | `(vehicle_id, recorded_at DESC)` |

### `battery_health`
| Column | Type | Constraints |
|---|---|---|
| `id` | `SERIAL` | Primary Key, Indexed |
| `vehicle_id` | `INTEGER` | FK -> `vehicles.id`, Not Null |
| `soh_percentage` | `FLOAT` | Not Null |
| `measured_capacity_ah` | `FLOAT` | Not Null |
| `reference_capacity_ah` | `FLOAT` | Not Null |
| `calculated_at` | `TIMESTAMPTZ` | Default `now()`, Not Null |
| *(Composite Index)* | `ix_battery_health_vehicle_time` | `(vehicle_id, calculated_at DESC)` |

## 2. Backup, Restore & Rollback Procedures

- **Create Backup:**
  ```bash
  pg_dump -h localhost -p 5432 -U <db_user> -F p -f backups/rtbhms_backup.sql rtbhms_db
  ```
- **Verify Restoration (Non-Destructive):**
  ```bash
  createdb rtbhms_restore_test
  psql -d rtbhms_restore_test -f backups/rtbhms_backup.sql
  psql -d rtbhms_restore_test -c "SELECT count(*) FROM vehicles;"
  dropdb rtbhms_restore_test
  ```
- **Migration Safety:** `python -m src.database.init_db` uses `CREATE TABLE IF NOT EXISTS` (via SQLAlchemy) and `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`, preserving all existing rows.
