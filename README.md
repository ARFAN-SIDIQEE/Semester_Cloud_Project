# MenuCloud — Cloud-Based Multi-Restaurant Digital Menu Management & Display System

MenuCloud is a full-stack cloud application designed for centralized management of multiple restaurants, their subscriptions, versioned digital menu images stored in Amazon S3, and customer-facing full-screen displays that automatically update without manual browser refreshes.

## Architecture Overview

```
[Admin Browser] ──HTTPS──▶ [Nginx Reverse Proxy :80/:443]
[TV / Display /display/REST001] ──Polling (5s)──▶ [Nginx]
                                                    │
                                                    ▼
                                       [Node.js + Express API (:3000)]
                                         ├── JWT Auth & RBAC Middleware
                                         ├── Zod DTO & Binary Validators
                                         ├── Swagger OpenAPI (/api/docs)
                                         │
                                         ├──▶ [MongoDB Atlas (Mongoose)]
                                         │     (admins, restaurants, menus,
                                         │      subscriptions, counters, logs)
                                         │
                                         └──▶ [Amazon S3 (AWS SDK v3)]
                                               (versioned PNG/JPG menu objects)
```

## Key Capabilities

- **Administrator Authentication**: Bcrypt password hashing, JWT authentication, protected admin routes, token revocation on logout, and one-time initial setup when environment credentials are unset.
- **Restaurant Management**: Full CRUD with atomic sequential ID generation (`REST001`, `REST002`, `REST003`), search/filtering, and operational status control.
- **Cloud Menu Management**: Authoritative server-side PNG/JPG/JPEG signature verification, upload progress tracking, versioned menu replacement with confirmation, and complete upload history.
- **Customer Digital Displays (`/display/:restaurantId`)**: Full-screen display isolated per restaurant ID, polling `/api/v1/display/:restaurantId/version` every 5 seconds and refreshing the menu image automatically only when that restaurant's menu version changes.
- **Subscription Enforcement**: Activating or deactivating a subscription immediately controls display availability and blocks public menu exposure when inactive.
- **API Documentation**: Interactive OpenAPI 3.0.3 Swagger UI served at `/api/docs`.

## Environment Configuration

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Configure `MONGODB_URI`, `AWS_REGION`, `AWS_S3_BUCKET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, and optionally `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
3. When `MONGODB_URI` or AWS S3 variables are omitted in local development, the backend runs with a transparent local fallback adapter and reports exact driver status in `/api/v1/health`.

## Local Development & Testing

```bash
npm install
npm run dev       # Starts Express + Vite on http://localhost:3000
npm run lint      # TypeScript type-checking
npm test          # Executes Vitest unit, integration, and API contract tests
npm run build     # Builds production frontend bundle
```

## Production Docker Deployment

```bash
docker compose up -d --build
```

See `docs/PROJECT_REPORT.md` for the complete architecture diagram, database design, AWS EC2/S3/CloudWatch deployment instructions, HTTPS setup, and university demonstration checklist.
