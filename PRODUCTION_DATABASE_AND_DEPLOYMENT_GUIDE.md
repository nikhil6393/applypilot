# Production Database & Deployment Architecture Guide

## 1. Why SQLite Fails in Production Deployment

Deploying applications that rely exclusively on local file-based SQLite (`better-sqlite3`) to modern cloud hosting platforms frequently fails due to three fundamental architectural bottlenecks:

| Deployment Risk | Cause | Consequence |
| :--- | :--- | :--- |
| **Ephemeral Disk Wipeouts** | Platforms like **Render (free tier), Vercel, Railway, Fly.io, Heroku, AWS ECS/Fargate** use stateless, ephemeral containers. Every time a new version deploys or a container sleeps/restarts, the local disk is wiped. | All registered user accounts, candidate profiles, saved resumes, and applied jobs stored in `./data/applypilot.db` are **permanently lost**. |
| **C++ Native Addon Build Breaks** | `better-sqlite3` is a compiled native C addon requiring `node-gyp`, Python, and C++ compilers (`make`, `g++`, `gcc`). | Container builds fail with `gyp ERR! build error` or `NODE_MODULE_VERSION` mismatches between local Windows/Mac and Linux production runners. |
| **Concurrency & File Locking (`SQLITE_BUSY`)** | SQLite uses OS file locking for writes. In multi-instance deployments or when concurrent scraper jobs write simultaneously, the file locks. | Requests crash with `SqliteError: database is locked (SQLITE_BUSY)`. |

---

## 2. Production Alternatives to SQLite

To ensure **zero deployment failures** and **permanent data persistence**, ApplyPilot supports modern cloud database engines:

### Alternative 1: Hosted PostgreSQL via Supabase (Recommended & Integrated)
* **Architecture**: Cloud-managed PostgreSQL accessible over native HTTP / PostgREST.
* **Why it never fails on deploy**:
  * **Zero Native C++ Compilation**: Uses Node's standard `fetch()` API (`applypilot/server/store/supabase.js`) with zero npm dependencies.
  * **Persistent Storage**: Data lives independently of ephemeral web containers.
  * **Zero Lock Contention**: Handles thousands of concurrent transactions seamlessly.
  * **Free Tier**: 500 MB storage, 50,000 monthly active users, daily automated backups.

### Alternative 2: Neon Serverless PostgreSQL (`@neondatabase/serverless`)
* **Architecture**: Serverless PostgreSQL engine with connection pooling over WebSockets/HTTP.
* **Why it never fails on deploy**:
  * Scale-to-zero when idle, zero connection limit bottlenecks on serverless functions.
  * 100% Postgres SQL dialect compatibility.

### Alternative 3: Turso (Cloud-Distributed libSQL)
* **Architecture**: Cloud-hosted libSQL (SQLite fork) connected over HTTP via `@libsql/client`.
* **Why it never fails on deploy**:
  * Retains SQLite query syntax without maintaining a local file on the server.
  * Pure JavaScript client without C++ compilation requirements.

---

## 3. ApplyPilot Hybrid Dual-Mode Architecture

ApplyPilot now implements an automated dual-mode adapter:

```mermaid
flowchart TD
    Start["Application Boots (server.js)"] --> Check{"Cloud Database Credentials Set?"}
    Check -- "SUPABASE_URL & KEY Present" --> CloudMode["Mode 1: Cloud PostgreSQL Engine\n(Zero local file locks, survives all deploys)"]
    Check -- "No Cloud Credentials" --> LocalMode["Mode 2: Local SQLite + WAL Engine\n(PRAGMA busy_timeout=5000, WAL journal)"]
    CloudMode --> CloudWrites["Writes sync to Cloud Postgres directly"]
    LocalMode --> LocalWrites["Writes persist to ./data/applypilot.db"]
```

1. **Production Mode (Cloud PostgreSQL)**:
   * When `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided in the production environment variables, all user registrations, profile updates, and parsed resumes synchronize directly to cloud PostgreSQL.
2. **Local Fallback Mode (Development)**:
   * When running offline or locally, ApplyPilot safely uses `data/applypilot.db` configured with `WAL` mode and `busy_timeout = 5000ms`.

---

## 4. How to Migrate from Local SQLite to Supabase

To copy all your current local accounts, resumes, and candidate profiles into cloud PostgreSQL:

1. Create a free project at [supabase.com](https://supabase.com).
2. Copy your Project URL and `service_role` secret from **Project Settings &rarr; API**.
3. In `applypilot/.env`, configure:
   ```env
   SUPABASE_URL=https://your-project.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=your-service-role-key-here
   ```
4. Run the automated migration script:
   ```bash
   cd applypilot
   node server/scripts/sync-sqlite-to-supabase.js
   ```
5. Deploy your container or Node application to **Render, Railway, Fly.io, or Vercel** with the above environment variables configured in their settings dashboard. Your data will persist seamlessly across every deploy.
