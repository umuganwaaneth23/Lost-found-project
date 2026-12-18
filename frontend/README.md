# Frontend

ClaimBack uses React and Vite. Start Express on port 4000 with
`npm --prefix backend start` and Vite with `npm --prefix frontend run dev`
from the repository root. Open [the app](http://localhost:5173) or
[Swagger UI](http://localhost:5173/documentation/swagger.html).

The default `VITE_API_BASE_URL=/api` works with Vite's proxy and the combined
Vercel deployment. A separate backend can be selected by setting this value
to its HTTPS URL ending in `/api` before building. The Swagger links use that
backend's origin. See [deployment steps](../backend/deploy.md).
