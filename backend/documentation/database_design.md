# ClaimBack database design

The database is `lost_found_db` and uses MySQL InnoDB foreign keys.

```mermaid
erDiagram
    USERS ||--o{ ITEMS : submits
    USERS ||--o{ NOTIFICATIONS : receives
    USERS ||--o{ ACTIVITY_LOGS : generates
    USERS ||--o{ ADMIN_ACTIONS : performs
    ITEMS ||--o{ MATCHES : lost_or_found
    USERS {
        int user_id PK
        string full_name
        string email UK
        string password
        enum role
        enum account_status
    }
    ITEMS {
        int item_id PK
        int user_id FK
        enum report_type
        string item_name
        string category
        date item_date
        enum status
    }
    MATCHES {
        int match_id PK
        int lost_item_id FK
        int found_item_id FK
        decimal match_score
        enum finder_response
        enum admin_status
    }
```
