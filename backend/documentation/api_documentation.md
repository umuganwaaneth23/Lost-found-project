# ClaimBack API

## Swagger UI

Open [Swagger UI](http://localhost:4000/documentation/swagger.html) or download
the [OpenAPI JSON](http://localhost:4000/documentation/openapi.json).
The local API base URL is `http://localhost:4000/api`.

Protected endpoints require `Authorization: Bearer <token>`. Paste the token
in Swagger UI's **Authorize** dialog. Swagger adds the `Bearer` prefix automatically.

| Method | Endpoint | Role | Purpose |
|---|---|---|---|
| POST | /auth/register | Public | Register FINDER or NORMAL_USER |
| POST | /auth/login | Public | Get bearer token |
| POST | /auth/logout | Authenticated | End client-side session |
| GET | /auth/profile | Authenticated | Get profile |
| PUT | /auth/profile | Authenticated | Update profile |
| GET | /health | Public | Verify API availability |
| POST | /uploads/image | Authenticated | Upload JPEG, PNG or WebP image |
| GET | /admin/dashboard | ADMIN | Dashboard totals |
| GET | /admin/users | ADMIN | List users |
| GET | /admin/finders/pending | ADMIN | Pending Finder accounts |
| PATCH | /admin/finders/{id}/approve | ADMIN | Approve Finder |
| PATCH | /admin/finders/{id}/reject | ADMIN | Reject Finder |
| PATCH | /admin/users/{id}/status | ADMIN | Change account status |
| GET | /admin/items | ADMIN | List reports |
| DELETE | /admin/items/{id} | ADMIN | Close inappropriate report |
| GET | /admin/matches | ADMIN | List matches |
| PATCH | /admin/matches/{id}/review | ADMIN | Review match |
| GET | /admin/activity-logs | ADMIN | Activity logs |
| GET | /admin/reports | ADMIN | Statistics |
| GET | /admin/actions | ADMIN | Administrator decisions |
| POST | /finder/lost-items | FINDER | Create lost report |
| GET | /finder/lost-items | FINDER | List own lost reports |
| GET/PUT/DELETE | /finder/lost-items/{id} | FINDER | Manage own report |
| GET | /finder/matches | FINDER | List own matches |
| GET | /finder/matches/{id} | FINDER | Review match details |
| PATCH | /finder/matches/{id}/response | FINDER | Confirm or reject |
| POST | /user/found-items | NORMAL_USER | Create found report |
| GET | /user/found-items | NORMAL_USER | List own found reports |
| GET/PUT/DELETE | /user/found-items/{id} | NORMAL_USER | Manage own report |
| GET | /notifications | Authenticated | Personal notifications |
| PATCH | /notifications/{id}/read | Authenticated | Mark read |
