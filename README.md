# ClaimBack - Lost and Found

ClaimBack is a lost-and-found platform with a React frontend and an Express API
backed by PostgreSQL and Prisma.

## Live links

- **Frontend:** <https://loastandfound00.vercel.app/>
- **Swagger UI:** <https://loastandfound01.vercel.app/documentation/swagger.html>
- **API health:** <https://loastandfound01.vercel.app/api/health>
- **Backend:** <https://loastandfound01.vercel.app/>

In Swagger UI, run `GET /health` to check the API and database connection. To
try protected endpoints, call `POST /auth/login`, then select **Authorize** and
paste the returned token.

## Project structure

- `frontend/` - React and Vite user interface.
- `backend/` - Express API, Prisma schema, PostgreSQL integration, and Swagger
  specification.

## Run locally

Use Node.js 22 or later. From the repository root, install each app's
dependencies:

```powershell
npm.cmd --prefix backend ci
npm.cmd --prefix frontend ci
```

Copy `backend/.env.example` to `backend/.env`, then set the required database
URL and application secret. Keep real credentials in environment variables;
never commit `.env` files.

Run the API and frontend in separate terminals:

```powershell
npm.cmd --prefix backend start
npm.cmd --prefix frontend run dev
```

The local frontend is at <http://localhost:5173> and local Swagger UI is at
<http://localhost:4000/documentation/swagger.html>.

## Deployment

The frontend and backend are deployed separately on Vercel. The frontend
configuration forwards `/api` requests to the backend deployment. See
[`backend/deploy.md`](backend/deploy.md) for backend environment and deployment
details.
