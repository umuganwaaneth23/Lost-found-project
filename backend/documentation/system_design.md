# Backend system design

## Architecture
The API is a Node.js/Express service. `src/server.js` loads environment
configuration and starts the HTTP server; `src/app.js` defines the `/api`
routes and middleware. PostgreSQL stores the application
records and `pg` handles application queries. A one-time migration script uses
`mysql2` to read existing MySQL records. Matching, validation, and
token/password helpers are kept in separate modules. Vite proxies API and
documentation requests during development. Vercel serves the React build and
Swagger assets alongside the Express function. Neon hosts PostgreSQL and
Cloudinary can store uploaded images.

## Security
- Passwords use bcrypt hashes and retain compatibility with existing `$2y$`
  hashes in the migrated account store.
- Protected endpoints require signed bearer tokens.
- Account status is checked for every protected request.
- Administrative and role routes require both role and active-status checks.
- SQL statements use parameterized PostgreSQL queries.
- Configuration and database passwords come from environment variables.
- Security headers restrict MIME sniffing and framing.
- Image uploads are type and size checked and stored with generated names.
- Production startup requires an application signing secret.

## Matching
The matching engine compares item name, category, description, location, and date proximity. A weighted score of at least 60 creates a possible match. This is a suggestion only; the Finder must confirm or reject it.
