# ClaimBack Backend

The backend is a Node.js and Express REST API using Prisma with PostgreSQL.
Neon is supported. The API is mounted at `/api`.

## Structure

- `src/` — Express app, server, database adapter, auth, and validation.
- `prisma/` — Prisma schema for users, items, matches, notifications, activity
  logs, and administrator actions.
- `scripts/` — database, administrator, cleanup, and MySQL import commands.
- `tests/` — Node.js API tests, Swagger smoke test, and Postman collection.
- `documentation/` — API and system documentation.
- `uploads/` — local uploads. Vercel uses Cloudinary for images.
- `public/documentation/` — Swagger UI and the OpenAPI specification.
- `api/index.js` — the Express entry point for Vercel.

## Local setup

From the repository root:

```powershell
if (-not (Test-Path backend\.env)) { Copy-Item backend\.env.example backend\.env }
npm --prefix backend ci
npm --prefix frontend ci
npm --prefix backend run db:validate
npm --prefix frontend test
npm --prefix frontend run build
npm --prefix backend test
npm --prefix backend run build
npm --prefix backend start
```

Set `DATABASE_URL` to Neon's pooled URL, `DIRECT_URL` to its direct URL, and
`APP_SECRET` to a private random value in `backend/.env`. The actual `.env` is
ignored by Git. Never paste database credentials into chat or commit them.

Open [Swagger UI](http://localhost:4000/documentation/swagger.html) and execute
`GET /health` to verify the database connection. The [backend root](http://localhost:4000)
shows `===BACKEND IS RUNNING======`. The [API index](http://localhost:4000/api)
lists the health and documentation paths.

For frontend development, run `npm --prefix frontend run dev` in another
terminal and open `http://localhost:5173`.

Only run `npm run db:push` after backing up the database and reviewing the
Prisma changes. The command modifies database schema and is not run at startup.

## Deploy

See [deploy.md](./deploy.md) for Vercel and Node.js deployment steps.
