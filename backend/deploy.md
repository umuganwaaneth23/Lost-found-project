# Deploy ClaimBack with Neon

ClaimBack uses Express, Vite and Neon Postgres. Use Node.js 22 or later.
Keep credentials in `backend/.env` and your host's private environment settings.
Rotate any shared secrets. Only public configuration belongs in `VITE_*` variables.

## Vercel on one domain

1. Import the repository or open the project behind `lostandfound00.vercel.app`.
   Use `frontend` as the Root Directory. Enable **Include source files outside
   of the Root Directory in the Build Step** so the build can read `backend`.
2. Use the install and build commands in `frontend/vercel.json`. The build installs
   both projects, generates Prisma Client, packages Express in `api/index.js`
   and copies the Swagger files into the static site.
3. Configure the following variables in the Vercel project for Production.
   Set them separately for any previews that should access a database.

   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL` | Pooled Neon URL with TLS and channel binding |
   | `PG_SSL` | `true` |
   | `APP_SECRET` | A private, stable random signing key |
   | `CORS_ORIGIN` | `https://lostandfound00.vercel.app` |
   | `VITE_API_BASE_URL` | `/api` |

4. Redeploy after changing variables. Open `/backend` for the server banner,
   `/api/health` for the database check, and `/documentation/swagger.html`
   for Swagger UI. In Swagger, expand **GET /health**, click **Try it out**,
   then **Execute**. Expect HTTP 200 with `database` set to `connected`.

Only the migration tool needs `DIRECT_URL`. Neither deployment runs a schema push.
To enable image uploads on Vercel, configure `CLOUDINARY_CLOUD_NAME`,
`CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` on the project running Express.

## Standalone backend on Vercel

Use `backend` as the project's Root Directory and the settings from
`backend/vercel.json`. Configure the same server variables as above.
The root displays `===BACKEND IS RUNNING======`. Swagger UI is at
`https://<backend-domain>/documentation/swagger.html`. To use that deployment
from a separate frontend, set its `VITE_API_BASE_URL` to
`https://<backend-domain>/api` and rebuild the frontend.

## Local setup

1. Copy `backend/.env.example` to `backend/.env` if the latter is missing.
2. Set `DATABASE_URL` to Neon's pooled URL and `DIRECT_URL` to its direct URL.
3. Use a private random `APP_SECRET`.
4. Install, build and test from the repository root.

   ```powershell
   npm --prefix backend ci
   npm --prefix frontend ci --include=dev
   npm --prefix backend run db:validate
   npm --prefix frontend test
   npm --prefix frontend run build
   npm --prefix backend test
   npm --prefix backend run build
   ```

5. To run locally, start the API with `npm --prefix backend start` and the
   frontend with `npm --prefix frontend run dev` in separate terminals. Vite
   proxies `/api`, `/backend` and `/documentation` to Express.

## Apply the database schema

Before changing the database schema, create and verify a restorable backup and
inspect the existing schema. Apply the reviewed changes from the repository root.

```powershell
npm --prefix backend run db:push
```

This changes database structure. Do not use `--accept-data-loss` or
`--force-reset`. Stop if Prisma reports a destructive or unexpected change.
No database schema push or record migration is run automatically.

## Deploy to a Node.js host

1. Connect the repository and choose Node 22 or later as the runtime.
2. Build the API from the repository root.

   ```text
   npm --prefix backend ci && npm --prefix backend run build
   ```

3. Set the start command to `npm --prefix backend start` and health check to
   `/api/health`.
4. Configure `DATABASE_URL`, a strong `APP_SECRET`,
   and `NODE_ENV=production` in the host's private environment settings.
   Configure Cloudinary values there if hosted image storage is needed.
5. Set `CORS_ORIGIN` only if hosting the frontend on a separate domain. For a
   same-origin deployment, the default relative API URL is sufficient.
6. After reviewing and safely applying the Prisma schema, verify `/`,
   `/api/health`, and `/documentation/swagger.html`.

Host the Vite build separately and configure its API URL as described above.
