# Cloud Computing Semester Project Report — MenuCloud

## 1. Project Introduction & Objectives
MenuCloud is a centralized cloud-based multi-restaurant digital menu management and display system. It enables an authorized administrator to register restaurants with sequential identifiers (`REST001`, `REST002`, ...), manage restaurant subscriptions, upload and replace PNG/JPG/JPEG menu images in cloud object storage (Amazon S3), and serve dedicated customer-facing display routes (`/display/REST001`) that automatically detect menu version changes every 5 seconds without manual page refreshes.

## 2. Functional Requirements
1. **Administrator Authentication**: Bcrypt-hashed credentials, JWT access tokens, protected admin routes, logout revocation, no public admin sign-up.
2. **Restaurant Management**: Create, read, update, search, filter, and activate/deactivate restaurants with atomic `REST001` ID generation.
3. **Subscription Management**: Activate/deactivate restaurant subscriptions; inactive subscriptions block menu uploads and hide active menus from public display endpoints.
4. **Menu Upload & Replacement**: Validate PNG/JPG/JPEG signatures (magic bytes + structural checks + 10 MB limit), store objects in Amazon S3, archive old versions, and maintain `menu_upload_history`.
5. **Customer Digital Display**: Isolated full-screen `/display/:restaurantId` routes polling `/api/v1/display/:restaurantId/version` every 5 seconds and updating only when the target restaurant's version changes.

## 3. Non-Functional Requirements
- **Security**: Helmet security headers, strict CORS allow-list, rate limiting, NoSQL operator sanitization, Zod DTO validation, server-side binary signature verification, and no leaked secrets or stack traces.
- **Reliability & Isolation**: Atomic counter sequence for concurrent restaurant creation; isolated per-restaurant polling so updating `REST001` never alters `REST002`.
- **Observability**: Health readiness endpoints (`/api/v1/health`, `/api/v1/health/ready`) and AWS CloudWatch CPU/memory/disk/log monitoring.

## 4. System Architecture Diagram

```
                      +-----------------------------------+
                      |   Public Internet (HTTPS :443)    |
                      +-----------------+-----------------+
                                        |
                                        v
+-------------------------------------------------------------------------------+
| AWS EC2 Instance (Docker Host + Security Group: 22, 80, 443)                  |
|                                                                               |
|  +-------------------------+       +---------------------------------------+  |
|  | Nginx Reverse Proxy     | ----> | MenuCloud App Container (:3000)       |  |
|  | (TLS, Headers, Upload   |       | - React SPA + Admin Dashboard         |  |
|  |  Limit 15MB, Routing)   |       | - Customer Display (/display/REST001) |  |
|  +-------------------------+       | - REST API (/api/v1/*) & Swagger      |  |
|                                    +---------+------------------+----------+  |
|  +-------------------------+                 |                  |             |
|  | CloudWatch Agent        |                 |                  |             |
|  | (CPU, Mem, Disk, Logs)  |                 |                  |             |
|  +------------+------------+                 |                  |             |
+---------------|------------------------------|------------------|-------------+
                |                              |                  |
                v                              v                  v
     +---------------------+     +----------------------+   +------------------+
     | AWS CloudWatch      |     | MongoDB Atlas        |   | Amazon S3        |
     | Metrics & Alarms    |     | (6 Collections +     |   | Private Bucket   |
     +---------------------+     |  Atomic Counter)     |   | Presigned URLs   |
                                 +----------------------+   +------------------+
```

## 5. Database Design & ER Model
Collections defined in `backend/src/database/schemas.ts`:
- `admins`: `email` (unique index), `name`, `passwordHash`, `role`, `lastLoginAt`, timestamps.
- `restaurants`: `restaurantId` (unique index, `REST001`), `name`, `contactPerson`, `email`, `phone`, `address`, `status`, `subscriptionStatus`, `currentMenuVersion`, `lastMenuUpdatedAt`, text & compound status indexes.
- `subscriptions`: `restaurantRef` (unique ObjectId ref), `restaurantId` (unique), `restaurantName`, `status`, `activatedAt`, `deactivatedAt`, `updatedBy`, `notes`.
- `menus`: `restaurantRef`, `restaurantId`, `s3ObjectKey`, `storageProvider`, `imageUrl`, `fileName`, `fileSize`, `mimeType`, `version`, `status` (`ACTIVE`/`INACTIVE`), unique compound index `{ restaurantId: 1, version: -1 }`.
- `menu_upload_history`: Immutable audit log of `UPLOAD` and `REPLACE` events with `previousVersion`, `menuRef`, and timestamps.
- `activity_logs`: Chronological audit trail of `AUTH`, `RESTAURANT`, `MENU`, `SUBSCRIPTION`, and `SETTINGS` actions.
- `counters`: Atomic sequence counter (`_id: "restaurant_id"`, `$inc: { seq: 1 }`).
- `settings`: Global display polling interval configuration (`3000`–`60000` ms).

## 6. Cloud Services Used
- **AWS EC2**: Hosts Dockerized application and Nginx reverse proxy.
- **Amazon S3**: Private encrypted bucket storing menu PNG/JPEG objects retrieved via time-limited signed URLs.
- **AWS CloudWatch**: Collects CPU utilization, memory utilization, disk usage, EC2 status checks, and Nginx logs, with high-CPU alarm threshold (80%).
- **MongoDB Atlas**: Managed cloud database storing structured metadata and atomic sequence counters.

## 7. REST API Documentation
Interactive Swagger UI is served at `/api/docs` (OpenAPI JSON at `/api/docs.json`). All endpoints follow the standardized `{ success, message, data | errorCode, timestamp }` envelope.

## 8. Docker Implementation
- `Dockerfile`: Multi-stage Node 22 Alpine build running as non-root user `menucloud` with built-in `/api/v1/health/ready` healthcheck.
- `docker-compose.yml`: Orchestrates `app` and `nginx` containers over isolated bridge network `menucloud-net` with `unless-stopped` restart policies and persistent volumes.

## 9. AWS Deployment Procedure
1. Provision S3 bucket, IAM Instance Profile, Security Group, and CloudWatch alarm using `infrastructure/aws/ec2-cloudformation.yaml`.
2. Launch Ubuntu 24.04 EC2 instance (`t3.micro` free-tier eligible) attached to `MenuCloudInstanceProfile` and `WebSecurityGroup`.
3. Configure MongoDB Atlas cluster and whitelist the EC2 public IP in Atlas Network Access.
4. Clone repository on EC2, populate `.env` from `.env.example`, and execute `./infrastructure/scripts/deploy-ec2.sh`.
5. Configure DNS A record and run Certbot (`certbot --nginx -d your-domain`) to enable HTTPS TLS 1.2/1.3.

## 10. Networking & Security Configuration
- Security Group allows inbound TCP ports `80` (HTTP), `443` (HTTPS), and restricted `22` (SSH). Port `3000` is never exposed publicly; Nginx proxies traffic internally over `menucloud-net`.
- S3 bucket blocks all public ACLs/policies (`PublicAccessBlockConfiguration` enabled); backend issues presigned GET URLs without exposing AWS credentials to the browser.

## 11. Cloud Monitoring Procedure & Backup/Recovery
- Install `amazon-cloudwatch-agent` on EC2 using `infrastructure/aws/cloudwatch-agent-config.json`.
- Monitor EC2 CPU utilization, memory percentage, disk usage, and Nginx error logs in the CloudWatch console.
- Enable MongoDB Atlas automated snapshots and Amazon S3 bucket versioning (enabled in CloudFormation template) for point-in-time recovery.

## 12. Testing Methodology
Automated Vitest + Supertest suite (`tests/api.test.ts`) validates:
- Atomic sequential ID generation (`REST001`, `REST002`) under concurrent requests.
- Bcrypt authentication, JWT validation, expired/malformed token rejection, and protected route enforcement.
- Server-side binary image validation (rejecting non-image files, empty buffers, corrupted PNG headers).
- Menu upload, replacement confirmation validation, and `menu_upload_history` tracking.
- Subscription deactivation blocking both new uploads and public `/api/v1/display/:restaurantId` output.
- Restaurant display isolation (updating `REST001` increments only `REST001` version while `REST002` remains unchanged).
- Standardized success/error JSON output contracts and NoSQL operator injection rejection.

## 13. Screenshots Checklist (For Live Cloud Submission)
- [ ] Public cloud HTTPS application login page
- [ ] Admin dashboard overview showing KPI metrics and recent activity
- [ ] Restaurants table showing `ABC Restaurant` with auto-generated `REST001`
- [ ] Menu management page showing uploaded menu v1 and replacement v2
- [ ] `/display/REST001` in separate browser showing automatic update without reload
- [ ] AWS EC2 instance running state and Security Group rules
- [ ] Amazon S3 bucket containing uploaded menu object keys
- [ ] MongoDB Atlas collections (`restaurants`, `menus`, `subscriptions`)
- [ ] `docker ps` output showing healthy `menucloud-app` and `menucloud-nginx` containers
- [ ] AWS CloudWatch metrics dashboard (CPU, memory, status checks)

## 14. Challenges & Conclusion
Key engineering challenges solved include preventing race conditions in sequential ID generation via atomic counters, enforcing server-side binary image verification alongside S3 object isolation, and keeping display polling lightweight via a dedicated version-check endpoint so screens update seamlessly without full-page reloads.
