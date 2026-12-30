# StudioSpace Backend

The backend for **StudioSpace** — a peer-to-peer creative workspace & production
studio sharing platform where hosts list studios (photo studios, film stages,
podcast lounges, music suites, workshops) and customers book them by the hour.

Built with Node.js + Express (native ES Modules), the official MongoDB
Node.js driver, and a clean `routes → controllers → services → repositories`
architecture. **Studio and booking data is persisted in MongoDB** (`studios`
and `bookings` collections) by the normal server startup.

> **Authentication & authorization (implemented)**
>
> - **Better Auth** (native ESM, MongoDB adapter, email/password) is served
>   at `/api/auth/*` with a `role` field (`USER` default / `HOST`, never
>   client-settable). Protected endpoints verify the session server-side
>   and derive identity from it — client-supplied emails/IDs are ignored:
>   studio create/update/delete and image upload require `HOST` + ownership;
>   booking create/list/view/cancel are scoped to the customer or studio
>   owner; booking status changes are host-only. `POST /api/users/promote-to-host`
>   is admin-gated (`ADMIN_EMAILS` allowlist or `ADMIN_SECRET` header).
> - Without `BETTER_AUTH_SECRET`, `/api/auth/*` returns `503` and production
>   startup (`NODE_ENV=production`) refuses to run.
> - Normal server startup **requires MongoDB**: if `MONGODB_URI` is missing
>   or MongoDB is unreachable, the server exits with a clear configuration
>   error. It never silently falls back to in-memory storage. (The in-memory
>   repositories still exist and are used by the automated test suite, which
>   injects them explicitly.)

---

## Tech stack

| Area        | Choice                                                        |
| ----------- | ------------------------------------------------------------- |
| Runtime     | Node.js >= 18 (global `fetch`, `structuredClone`)             |
| Framework   | Express 4                                                     |
| Language    | JavaScript (native ES Modules, `"type": "module"`)            |
| Auth        | Better Auth (ESM, MongoDB adapter, email/password) at `/api/auth/*` |
| Validation  | Zod schemas in `src/validators/`                              |
| Database    | MongoDB via the official `mongodb` driver (7.x), shared pooled `MongoClient` |
| Uploads     | Multer (memory storage) → ImgBB API                           |
| CORS        | `cors` middleware, origins from `CLIENT_ORIGIN`               |
| Tests       | Jest + Supertest (`tests/`)                                   |
| Dev server  | nodemon (`npm run dev`)                                       |
| Storage     | MongoDB repositories in production; in-memory repositories retained for tests |

> **Driver version note:** the server pins the MongoDB driver to the 7.x line
> (patched for the SRV-validation advisory). Drivers 7.x/8.x build their
> handshake metadata with a dynamic `import('node:os')`, which Jest's vm
> contexts block unless Jest is run with `--experimental-vm-modules` — the
> `npm test` script already includes that flag, so just use `npm test`.

## MongoDB Atlas setup

You need a MongoDB connection string before the server can start.

1. **Create a cluster** — sign in at [cloud.mongodb.com](https://cloud.mongodb.com),
   create a free (M0) cluster in your preferred cloud/region. Atlas clusters
   run as replica sets, so multi-document transactions are supported.
2. **Create a database user** — *Database → Database Access → Add New Database
   User*: username + generated password, role `Read and write to any database`
   (or scoped to the `studiospace` database). Store the password in a password
   manager — you will need it in the connection string and cannot retrieve it
   later from Atlas.
3. **Configure the IP access list** — *Network Access → Add IP Address*: add
   your current IP for local development. (For deployed servers, allow the
   hosting provider's egress IPs. Avoid `0.0.0.0/0` except for short-lived
   demos.)
4. **Get the connection URI** — *Database → Connect → Drivers → Node.js*:
   copy the SRV URI, e.g.
   `mongodb+srv://<username>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority`
   Replace `<username>`/`<password>` with your database user, and put the
   database name in the path or rely on `MONGODB_DB_NAME` below.
5. **Put it in `server/.env`** (never commit `.env`, never put the URI in any
   `NEXT_PUBLIC_` variable):

   ```bash
   cp .env.example .env
   MONGODB_URI=mongodb+srv://USER:PASSWORD@CLUSTER.mongodb.net/?retryWrites=true&w=majority
   MONGODB_DB_NAME=studiospace
   ```

6. **Verify** — `npm run db:verify` (see below), then start the server.

A local `mongod` (e.g. from mongodb-memory-server in tests) works too:
`MONGODB_URI=mongodb://127.0.0.1:27017/studiospace`.

## Installation

Prerequisites: Node.js 18+ and npm.

```bash
cd server
npm install
```

## Local development

```bash
# 1. Create your local env file and set MONGODB_URI (never commit .env)
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env

# 2. Verify database connectivity (ping, db name, collections, indexes, counts)
npm run db:verify

# 3. Run with auto-reload during development (nodemon restarts on .js changes)
npm run dev

# …or run in production mode
npm start

# 4. Run the test suite
npm test
```

The API listens on `http://localhost:5000` by default (`PORT` env var).
Health check: `GET http://localhost:5000/api/health` (returns
`database: "mongodb"` when connected; `503` with `database: "disconnected"`
when MongoDB is configured but unreachable).

### Startup behaviour

`src/index.js` loads `.env`, **requires `MONGODB_URI`**, connects via the
shared `MongoClient` in `src/config/database.js` (ping + idempotent index
creation), optionally seeds demo data (below), then starts Express with the
MongoDB repositories. Any connection failure exits the process with a clear
error — credentials/URIs are never logged. `SIGINT`/`SIGTERM` trigger
graceful shutdown (HTTP server close, then MongoDB client close).
Note: whether `nodemon` picks up `.env` edits depends on its watch config —
if the running server misbehaves after editing `.env`, restart it manually.

## Environment configuration

Copy `.env.example` to `.env` and fill in values. Never commit `.env`.

| Variable                 | Default                 | Description                                                                 |
| ------------------------ | ----------------------- | --------------------------------------------------------------------------- |
| `PORT`                   | `5000`                  | Port the API listens on.                                                    |
| `CLIENT_ORIGIN`          | `http://localhost:3000` | Allowed frontend origin(s), comma-separated. Localhost `:5173` (Vite) also allowed when unset. |
| `MONGODB_URI`            | *(required)*            | MongoDB connection string (server-only secret). Server refuses to start without it. |
| `MONGODB_DB_NAME`        | `studiospace`           | Application database name.                                                  |
| `MONGODB_DNS_SERVERS`    | *(unset = system DNS)*  | Optional comma-separated DNS IPs (e.g. `8.8.8.8,8.8.4.4`) used for MongoDB SRV resolution. Leave unset in production; set for local dev if Node's default DNS (e.g. a broken loopback `127.0.0.1` resolver) refuses SRV queries with `ECONNREFUSED` while Windows resolves fine. Applied via `dns.setServers()` in `connectDatabase()` before any `MongoClient` is created, so dev server and `db:verify` behave identically. |
| `SEED_DEMO_DATA`         | `true` in `.env.example`| Opt-in demo seeding: **`true`** inserts sample data only into empty collections (see below). Set `false` to leave the database untouched. |
| `IMGBB_API_KEY`          | *(empty)*               | ImgBB key for `POST /api/uploads/image`. Empty → that endpoint returns `503`, never fake success. |
| `UPLOAD_MAX_FILE_SIZE_MB`| `5`                     | Maximum accepted upload size in megabytes.                                  |
| `MONGODB_TEST_URI`       | *(optional)*            | Connection string for the **separate test database** used by MongoDB integration tests. Never point this at the real application database. Unset → integration tests are safely skipped. |
| `BETTER_AUTH_SECRET`     | *(empty = auth off)*    | Long random secret (32+ chars, `openssl rand -base64 32`) enabling `/api/auth/*`. Empty → auth endpoints return `503` and protected APIs reject requests; production startup refuses to run without it. |
| `BETTER_AUTH_URL`        | *(optional)*            | Public base URL of this API for auth callbacks/cookies (e.g. `http://localhost:5000`; production: your HTTPS API URL). |
| `ADMIN_EMAILS`           | *(empty)*               | Comma-separated admin allowlist for HOST promotion (`POST /api/users/promote-to-host`). Empty → email-based promotion disabled. |
| `ADMIN_SECRET`           | *(empty)*               | Optional admin token accepted as the `x-admin-token` header for HOST promotion. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | *(empty = Google off)* | Google OAuth credentials. Both required to enable Google sign-in; redirect URI `<BETTER_AUTH_URL>/api/auth/callback/google`. Empty → provider returns a clear `PROVIDER_NOT_FOUND` error and email/password is unaffected. |

## Persistent storage architecture

```
src/config/database.js            Shared MongoClient singleton: connect (pooled,
                                  ping, indexes), getDb/getClient, pingDatabase,
                                  graceful close + SIGINT/SIGTERM registration
src/config/auth.js                Better Auth instance (mongodbAdapter on the shared
                                  Db, email/password) + toNodeHandler for Express;
                                  mounted at /api/auth/* before body parsing
src/repositories/
  mongoStudioRepository.js        MongoDB studios (production)
  mongoBookingRepository.js       MongoDB bookings (+ atomic confirm, overlap lookup)
  mongoMapping.js                 entity <-> document mapping (string id <-> _id)
  inMemoryStudioRepository.js     In-memory adapter (tests/fixtures only)
  inMemoryBookingRepository.js    In-memory adapter (tests/fixtures only)
src/services/seedService.js       Idempotent demo seeding (empty collections only)
scripts/verifyDatabase.js         npm run db:verify
```

**IDs:** existing entities use stable **string** ids (seed ids like
`seed-studio-1`, UUIDs for new records). Those strings are stored as the
MongoDB document `_id`, and mapped back to `id` on read — API responses,
frontend routes (`/studios/:id`, `/studios/edit/:id`) and the in-memory test
data are completely unchanged. Internal `_id` never leaks into responses.

**Collections & indexes** (created idempotently on every connect):

| Collection | Indexes |
| ---------- | ------- |
| `studios`  | `category_1`, `location_1`, `hourlyRate_1`, `rating_-1`, `createdAt_-1`, `ownerEmail_1` |
| `bookings` | `studioId_1_bookingDate_1_status_1`, `customerEmail_1`, `ownerEmail_1`, `status_1`, `bookingDate_1` |

No unique indexes are introduced that could reject legitimate bookings (the
`_id` uniqueness guarantees no duplicate records).

**Double-booking protection** is unchanged at the service level
(`newStart < existingEnd && newEnd > existingStart` against **Confirmed**
bookings for the same studio/date, re-checked at confirmation), and on
MongoDB the confirmation additionally runs inside a **multi-document
transaction** where the deployment supports it (Atlas replica sets do;
a standalone `mongod` automatically falls back to the same
check-then-update sequence). Booking totals are always computed server-side
from the studio's rate/deposit — client-sent `totalAmount`, `totalHours`,
`hourlyRate` or `status` are ignored.

### Demo seeding behaviour (`SEED_DEMO_DATA`)

When `SEED_DEMO_DATA=true`, startup calls `seedDemoDataIfEmpty()`:

- Studios are inserted **only if `studios` is empty** (the 10 samples from
  `src/data/seed.js`, preserving their seed ids).
- Bookings are inserted **only if `bookings` is empty** and every referenced
  studio exists (the 5 samples).
- Existing documents are **never deleted, overwritten, or duplicated** —
  restarting the server with seeding enabled is a no-op once data exists,
  and customer-created records are preserved.
- With `SEED_DEMO_DATA=false` (or unset), startup leaves the database
  completely unchanged.

## Project structure

```
server/
├── scripts/
│   └── verifyDatabase.js         npm run db:verify
├── src/
│   ├── index.js                  Entry: env -> Mongo connect -> optional seed -> listen (graceful shutdown)
│   ├── app.js                    createApp() factory (DI: Mongo repos in prod, in-memory in tests)
│   ├── config/
│   │   ├── env.js                PORT / CLIENT_ORIGIN / MONGODB_* / SEED_DEMO_DATA readers
│   │   └── database.js           Shared MongoClient, ping, indexes, graceful close
│   ├── constants.js              Categories, booking statuses, transition rules, messages
│   ├── data/seed.js              Demo studios & bookings (used by seeding + in-memory tests)
│   ├── repositories/             mongo* (production) + inMemory* (tests) + mongoMapping
│   ├── services/                 studio/booking/upload logic + seedService (idempotent seeding)
│   ├── controllers/  routes/  validators/  middleware/  utils/
├── tests/                        Jest + Supertest (in-memory suites always run;
│                                 MongoDB integration suite runs when MONGODB_TEST_URI is set)
├── .env.example
├── package.json
└── README.md
```

## API overview

Base URL (local): `http://localhost:5000`. The API contract is unchanged from
the in-memory phase:

```json
{ "success": true, "message": "…", "data": { } }
```

Errors: `{ "success": false, "message": "…", "errors": [ { "field": "…", "message": "…" } ] }`.
Status codes: `200/201` ok, `400` validation, `404` not found, `409` booking
conflict/invalid transition, `413` upload too large, `502` ImgBB error,
`503` ImgBB or database unavailable, `500` internal.

### Health

`GET /api/health` → `200 { data: { status: "ok", database: "mongodb" | "memory", uptimeSeconds, timestamp, environment } }`;
when MongoDB is configured but unreachable it returns
`503 { success: false, data: { status: "unavailable", database: "disconnected", … } }`
(no credentials or internal errors). `GET /health` is an alias; `GET /`
returns API info.

### Studios

| Method | Endpoint              | Description                                                                 |
| ------ | --------------------- | --------------------------------------------------------------------------- |
| POST   | `/api/studios`        | Create (`201`). Required: `title`, `category`, `hourlyRate`, `maxCapacity`, `location`, `overview`, `ownerName`, `ownerEmail`. Optional: `securityDeposit` (0), `address`, `image`, `gallery`, `amenities`, `rating`. |
| GET    | `/api/studios`        | List. Params: `search`/`q`, `category`, `location`, `minHourlyRate`, `maxHourlyRate`, `sort` (`newest`/`oldest`/`price-asc`/`price-desc`/`rating`), `page`, `limit`/`pageSize` (default 10, max 100). |
| GET    | `/api/studios/featured` | Six highest-rated studios.                                                |
| GET    | `/api/studios/mine`   | Signed-in user's studios (session identity; `401` signed out). Legacy `?ownerEmail=` only when no auth is configured (tests). |
| GET    | `/api/studios/:id`    | Studio incl. gallery, amenities, host info, reviews. `404` if missing.    |
| PATCH  | `/api/studios/:id`    | Partial update (at least one field; omitted fields preserved).            |
| DELETE | `/api/studios/:id`    | Delete; returns `{ data: { id } }`.                                         |

Studio object fields: `id, title, category, hourlyRate, securityDeposit,
maxCapacity, location, address, image, gallery, amenities, overview,
ownerName, ownerEmail, rating, reviews[], reviewCount, createdAt, updatedAt`.
Categories: `Photo Studio`, `Film Stage`, `Podcast Lounge`, `Music Suite`, `Workshop`.

### Bookings

| Method | Endpoint                  | Description                                                                 |
| ------ | ------------------------- | --------------------------------------------------------------------------- |
| POST   | `/api/bookings`           | Create (`201`, `Pending`). Send only `studioId`, `customerName`, `customerEmail`, `bookingDate`, `startTime`, `endTime` — totals/status are computed server-side. |
| GET    | `/api/bookings`           | List (newest first). Filters: `customerEmail`, `ownerEmail`, `studioId`, `status`; plus `page`/`limit`. |
| GET    | `/api/bookings/:id`       | One booking. `404` if missing.                                              |
| PATCH  | `/api/bookings/:id/cancel` | Cancel — **Pending only** (`409` otherwise).                              |
| PATCH  | `/api/bookings/:id/status` | Transitions: `Pending→Confirmed`, `Pending→Cancelled`, `Confirmed→Completed`. |

Booking rules: `bookingDate` must be a real, non-past `YYYY-MM-DD`;
`endTime > startTime`; `totalAmount = totalHours × hourlyRate + securityDeposit`
(deposit once per booking). Confirming re-checks double-booking against
Confirmed bookings (transactionally on MongoDB replica sets):
*"This studio is already booked for the selected time…"* (`409`).

### Image uploads (ImgBB)

`POST /api/uploads/image` — multipart field `image` (or `file`), JPEG/PNG/
WebP/GIF/AVIF, max `UPLOAD_MAX_FILE_SIZE_MB` (default 5). Returns
`{ data: { url, displayUrl, thumbUrl, mediumUrl, deleteUrl } }` (`201`).
Without `IMGBB_API_KEY` on the backend it returns `503` — never fake success.

## Testing

```bash
npm test                  # in-memory suites always run (56 tests);
                          # MongoDB integration suite (7 tests) runs only when
                          # MONGODB_TEST_URI is set, against that separate test DB
MONGODB_TEST_URI=mongodb://127.0.0.1:27017/studiospace-test npm test   # example
```

The MongoDB suite (`tests/mongoRepositories.test.js`) covers connection/ping,
indexes, studio & booking CRUD, filtering/sorting over HTTP, booking totals,
transitions, cancellation, double-booking (creation + confirmation),
exact response-envelope compatibility (no `_id` leakage), seed idempotency,
and persistence across disconnect/reconnect. It refuses to run unless the
test database name contains `test` and differs from `MONGODB_DB_NAME`, drops
only that test database, and cleans up after itself.
`tests/mongoUnavailable.test.js` covers missing/unreachable MongoDB
(including real server-startup exit behaviour) and health readiness `503`s.

## Limitations & future work

- **JWT cookie:** successful email/password sign-in/sign-up also sets an
  httpOnly `studiospace_token` JWT (HS256, 7-day expiry, signed with
  `BETTER_AUTH_SECRET`); protected endpoints accept it as an alternative to
  the Better Auth session (`POST /api/session/jwt` exchanges a verified
  session for the cookie, e.g. after Google redirects; sign-out clears it).
  The Better Auth session remains the primary mechanism.
- **Email verification/reset flows** are not enabled (`requireEmailVerification: false`);
  add a mail provider and flip it on for production. Live ImgBB uploads require
  a real `IMGBB_API_KEY`; without it `POST /api/uploads/image` returns `503`
  (manual image URLs still work).
- Payments, calendar availability beyond single-date bookings, review
  submission, and email notifications are future work.
- Transactions require a replica-set deployment (Atlas default); standalone
  `mongod` deployments use the safe check-then-update fallback.

## Security / operational notes

- MongoDB URI and ImgBB key live only in `server/.env` (git-ignored);
  `.env.example` contains placeholders only. Never put `MONGODB_URI` in
  `client/.env.local` or any `NEXT_PUBLIC_` variable.
- The MongoDB URI/credentials are never logged and never returned by the API
  (health reports only `mongodb` / `memory` / `disconnected`).
- JSON bodies capped at 1 MB; uploads capped per file and image-typed only;
  no uploaded file is written to disk.
- Unexpected server errors return a generic `500` (details logged server-side).
