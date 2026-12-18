# Frontend

ClaimBack uses React and Vite. Start Express on port 4000 with
`npm.cmd --prefix backend start` and Vite with `npm.cmd --prefix frontend run dev`
from the repository root. Open [the app](http://localhost:5173) or
[Swagger UI](http://localhost:5173/documentation/swagger.html).

The default `VITE_API_BASE_URL=/api` works with Vite's local proxy. On Vercel,
`vercel.json` forwards `/api` requests to the separately deployed backend.
The live API is at
`https://loastandfound01.vercel.app/api`; its Swagger UI is at
`https://loastandfound01.vercel.app/documentation/swagger.html`.

See the [backend deployment steps](../backend/deploy.md).
