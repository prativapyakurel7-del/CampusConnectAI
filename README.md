# CampusConnect AI

A cloud-ready **microservices** platform for a university campus. Students discover
and enroll in courses, join events, receive automatic notifications, and get
AI-powered recommendations — while lecturers manage courses and events. Built to be
containerised and deployed to AWS or Azure.

> Masters coursework project — demonstrates a service-oriented architecture, an API
> gateway, JWT authentication, a database-per-service pattern, and an AI service.

**New here? Read [`PROJECT.md`](./PROJECT.md)** — the complete single-file project
description (architecture, data model, request flows, deployment, and viva Q&A). This
README is the quick-start and API reference.

---

## 1. Features

- **Authentication & profiles** – register/login with hashed passwords and JWT
  sessions; roles for `student`, `lecturer`, `admin`; editable profile
  (name, department, bio).
- **Course management** – browse, **search** and filter the catalog by category,
  lecturers create courses (category, schedule, capacity), students enroll with
  **capacity checks**.
- **Event management** – browse, search and filter events; lecturers create events;
  students RSVP with capacity checks and see live RSVP counts.
- **Notifications** – enrollments and RSVPs automatically produce in-app notifications
  (services communicate over HTTP with an internal API key); mark one/all as read.
- **AI service** – personalised course/event recommendations and a campus chatbot with
  **multiple conversation threads** (sidebar, new chat, switch, delete like ChatGPT/Gemini)
  and rendered code blocks with copy buttons. Works with no API key (deterministic engine)
  and upgrades to an LLM if `GEMINI_API_KEY` (free tier) or `OPENAI_API_KEY` is provided;
  the UI shows **Online**/**Offline**.
- **Polished UI** – responsive Next.js app with a dashboard, catalog, course detail,
  events, notification inbox, AI assistant and profile pages.
- **API gateway** – Nginx routes every `/api/*` prefix to the owning service and
  serves the Next.js frontend.
- **Health endpoints** – every service exposes `/health` for orchestration probes.

---

## 2. Architecture

```
                         ┌────────────────────────────┐
                         │        Browser (UI)        │
                         └──────────────┬─────────────┘
                                        │ http://localhost:8080
                         ┌──────────────▼─────────────┐
                         │      Nginx API Gateway      │
                         │  /api/* routing + frontend  │
                         └───┬───────┬───────┬────┬────┘
             ┌───────────────┘       │       │    └───────────────┐
             ▼                       ▼       ▼                    ▼
     ┌───────────────┐      ┌───────────────┐ ┌───────────────┐ ┌───────────────┐
     │ user-service  │      │course-service │ │ event-service │ │notification-  │
     │   :4001       │      │   :4002       │ │   :4003       │ │service :4004  │
     │ auth + JWT    │      │ courses +     │ │ events +      │ │ in-app alerts │
     │               │      │ enrollments   │ │ RSVPs         │ │               │
     └──────┬────────┘      └──────┬────────┘ └──────┬────────┘ └──────┬────────┘
            │                      │   notifies      │  notifies       │
            │                      └────────────────►└────────────────►│
            │                                                          │
            ▼                      ▼                     ▼             ▼
     ┌──────────────────────────────────────────────────────────────────────┐
     │                    PostgreSQL 16  (database-per-service)             │
     │   users_db        courses_db        events_db        notifications_db │
     └──────────────────────────────────────────────────────────────────────┘

     ┌───────────────┐
     │  ai-service   │  FastAPI :8000 — reads course-service & event-service,
     │ recommends /  │  produces recommendations + chatbot answers.
     │ chat          │
     └───────────────┘

     Frontend: Next.js served through the gateway at "/".
```

**Request flow example (enroll):**

1. Browser `POST /api/courses/:id/enroll` → Nginx → `course-service`.
2. `course-service` validates the JWT, writes the enrollment to `courses_db`.
3. `course-service` calls `notification-service` internally (`x-internal-key`).
4. `notification-service` stores a notification in `notifications_db`.
5. The dashboard's Notifications tab shows the new alert.

---

## 3. Tech stack

| Layer            | Technology                                   |
| ---------------- | -------------------------------------------- |
| Frontend         | Next.js 14 (React 18, TypeScript)            |
| User/Course/Event/Notification services | Node.js 20, Express, `pg` |
| Auth             | JWT (`jsonwebtoken`), `bcryptjs`             |
| AI service       | Python 3.11, FastAPI, httpx                  |
| Database         | PostgreSQL 16 (one logical DB per service)   |
| API Gateway      | Nginx                                        |
| Orchestration    | Docker Compose                               |
| Cloud targets    | AWS ECS/Fargate + RDS, or Azure Container Apps + Azure Database for PostgreSQL |

---

## 4. Services & ports

| Service              | Internal port | Owns URL prefixes                         | Database           |
| -------------------- | ------------- | ----------------------------------------- | ------------------ |
| `frontend`           | 3000          | `/`                                       | –                  |
| `user-service`       | 4001          | `/api/auth`, `/api/users`                 | `users_db`         |
| `course-service`     | 4002          | `/api/courses`, `/api/enrollments`        | `courses_db`       |
| `event-service`      | 4003          | `/api/events`, `/api/rsvps`               | `events_db`        |
| `notification-service` | 4004        | `/api/notifications`                      | `notifications_db` |
| `ai-service`         | 8000          | `/api/ai`                                 | `ai_db`            |
| `postgres`           | 5432          | –                                         | all five           |
| `nginx`              | 80 → 8080     | gateway                                   | –                  |

Only the gateway (`8080`) is exposed to the host.

---

## 5. Prerequisites

- **Docker** and **Docker Compose** (Docker Desktop on macOS/Windows, or Docker
  Engine + Compose plugin on Linux).
- Port **8080** free on your machine.
- (Optional) `python3` on the host to run the demo seeder.

---

## 6. Quick start (the main path)

```bash
# 1. Configure environment (optional; sensible defaults are built in)
cp .env.example .env

# 2. Build and start the whole stack
docker compose up -d --build

# 3. Watch the services boot (optional)
docker compose ps

# 4. Seed demo accounts, courses and events
python3 scripts/seed.py

# 5. Open the app
#    http://localhost:8080
```

Demo logins created by the seeder:

| Role     | Email                | Password      |
| -------- | -------------------- | ------------- |
| Lecturer | `lecturer@campus.edu`| `password123` |
| Student  | `student@campus.edu` | `password123` |

Stop everything with:

```bash
docker compose down          # keep the database volume
docker compose down -v       # wipe data too
```

> If you ran an older version of this project, do `docker compose down -v` once so the
> new databases/columns are created cleanly.

### Manual demo without the seeder

1. Open `http://localhost:8080/register`, create a **Lecturer** account.
2. In the dashboard, open **Courses → Create a course** and add one.
3. Log out, register a **Student** account.
4. Enroll in the course, then open the **Notifications** tab — the alert appears.
5. Click **AI recommendations** to see personalised suggestions; try the chatbot.

---

## 7. Configuration

Copy `.env.example` to `.env` and adjust:

| Variable          | Purpose                                              | Default              |
| ----------------- | ---------------------------------------------------- | -------------------- |
| `JWT_SECRET`      | Signs/verifies JWTs across all services              | `dev-secret-change-me` |
| `INTERNAL_API_KEY`| Guards service-to-service notification calls         | `internal-dev-key`   |
| `GEMINI_API_KEY`  | Optional; free-tier Gemini key enables LLM answers     | empty (fallback engine) |
| `GEMINI_MODEL`    | Gemini model name                                     | `gemini-flash-lite-latest` |
| `OPENAI_API_KEY`  | Optional paid LLM; used only if Gemini key is empty    | empty                |
| `OPENAI_MODEL`    | Model name when an OpenAI key is set                  | `gpt-4o-mini`        |

> **Change `JWT_SECRET` and `INTERNAL_API_KEY` before deploying anywhere public.**

---

## 8. API reference

All requests go through the gateway at `http://localhost:8080`. Protected routes
need `Authorization: Bearer <token>`.

### Auth / users — `user-service`

| Method | Path                  | Auth | Body                          |
| ------ | --------------------- | ---- | ----------------------------- |
| POST   | `/api/auth/register`  | –    | `{ name, email, password, role?, department? }` |
| POST   | `/api/auth/login`     | –    | `{ email, password }`         |
| GET    | `/api/auth/me`        | ✔    | –                             |
| PATCH  | `/api/auth/me`        | ✔    | `{ name?, department?, bio? }`|
| GET    | `/api/users/:id`      | –    | –                             |

### Courses — `course-service`

| Method | Path                          | Auth            | Notes / Body                            |
| ------ | ----------------------------- | --------------- | --------------------------------------- |
| GET    | `/api/courses`                | –               | `?q=` search, `?category=` filter       |
| GET    | `/api/courses/mine/created`   | lecturer/admin  | Courses created by the caller           |
| GET    | `/api/courses/:id`            | –               | Includes enrolled count                 |
| POST   | `/api/courses`                | lecturer/admin  | `{ title, code?, description?, credits?, category?, schedule?, capacity? }` |
| POST   | `/api/courses/:id/enroll`     | ✔               | Capacity-aware (409 when full)          |
| DELETE | `/api/courses/:id/enroll`     | ✔               | –                                       |
| GET    | `/api/enrollments/mine`       | ✔               | –                                       |

### Events — `event-service`

| Method | Path                    | Auth            | Notes / Body                                     |
| ------ | ----------------------- | --------------- | ------------------------------------------------ |
| GET    | `/api/events`           | –               | `?q=` search, `?category=` filter                |
| GET    | `/api/events/:id`       | –               | Includes RSVP count                              |
| POST   | `/api/events`           | lecturer/admin  | `{ title, description?, location?, category?, capacity?, starts_at? }` |
| POST   | `/api/events/:id/rsvp`  | ✔               | Capacity-aware (409 when full)                   |
| GET    | `/api/rsvps/mine`       | ✔               | –                                                |

### Notifications — `notification-service`

| Method | Path                              | Auth          | Body                                   |
| ------ | --------------------------------- | ------------- | -------------------------------------- |
| GET    | `/api/notifications`              | ✔             | –                                      |
| GET    | `/api/notifications/unread-count` | ✔             | –                                      |
| PATCH  | `/api/notifications/:id/read`     | ✔             | –                                      |
| PATCH  | `/api/notifications/read-all`     | ✔             | –                                      |
| POST   | `/api/notifications`              | internal key  | `{ user_id, type, title, message }`    |

### AI — `ai-service`

| Method | Path                | Auth | Body / notes                                   |
| ------ | ------------------- | ---- | ---------------------------------------------- |
| POST   | `/api/ai/recommend` | ✔    | `{ interests?: string[], limit?: number }`     |
| POST   | `/api/ai/chat`      | ✔    | `{ message, conversation_id? }` → `{ answer, provider, conversation_id, title }` |
| GET    | `/api/ai/conversations` | ✔ | List the user's chat threads                  |
| POST   | `/api/ai/conversations` | ✔ | `{ title? }` → new empty thread             |
| GET    | `/api/ai/conversations/:id/messages` | ✔ | Messages in one thread      |
| DELETE | `/api/ai/conversations/:id` | ✔ | Delete a thread and its messages       |
| GET    | `/api/ai/history`   | ✔    | Legacy: most recent thread's messages         |
| DELETE | `/api/ai/history`   | ✔    | Legacy: clear all of the user's threads       |
| GET    | `/api/ai/status`    | –    | `{ llm, provider, model }`                    |

### Health

`GET /health` on every service returns `{ "status": "ok", "service": "..." }`.
They are reachable inside the Docker network, e.g.
`docker compose exec user-service wget -qO- http://localhost:4001/health`.

### curl examples

```bash
# Register and capture a token
TOKEN=$(curl -s -X POST http://localhost:8080/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"Test","email":"t@campus.edu","password":"password123","role":"student"}' \
  | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')

curl -s http://localhost:8080/api/courses
curl -s http://localhost:8080/api/auth/me -H "Authorization: Bearer $TOKEN"
curl -s -X POST http://localhost:8080/api/ai/recommend \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"interests":["cloud"]}'
```

---

## 9. Project structure

```
CampusConnectAI/
├── docker-compose.yml         # Orchestrates all services + Postgres + gateway
├── PROJECT.md                 # Complete single-file project description
├── .env.example               # Environment template
├── db/init/01-databases.sql   # Creates one database per service
├── nginx/default.conf         # API gateway routing
├── scripts/seed.py            # Seeds demo users/courses/events (stdlib only)
├── ai-service/                # FastAPI recommendation + chat (history in ai_db)
│   ├── main.py
│   ├── requirements.txt
│   └── Dockerfile
├── user-service/              # Node/Express auth + profiles
├── course-service/            # Node/Express courses + enrollments
├── event-service/             # Node/Express events + RSVPs
├── notification-service/      # Node/Express in-app notifications
└── frontend/                  # Next.js 14 app (App Router, TypeScript)
    ├── app/
    │   ├── page.tsx           # landing
    │   ├── login/ register/   # auth pages
    │   └── (app)/             # authenticated shell + pages
    │       ├── dashboard/ courses/ courses/[id]/
    │       ├── events/ notifications/ assistant/ profile/
    │       └── layout.tsx
    ├── components/            # AppShell, ui, icons, Modal
    └── lib/                   # api.ts, auth.tsx, types.ts
```

Each Node service follows the same template: `index.js`, `package.json`,
`Dockerfile`, `.dockerignore`. Each image installs only its own dependencies and
runs `node index.js`; tables are created on startup (`CREATE TABLE IF NOT EXISTS`).

---

## 10. Local development (optional, without full Docker)

Run infrastructure in Docker, then services on the host:

```bash
# Postgres with the five databases pre-created
docker compose up -d postgres

# user-service (repeat per service in separate terminals, adjusting PORT/DATABASE_URL)
cd user-service
npm install
PORT=4001 \
DATABASE_URL=postgres://postgres:postgres@localhost:5432/users_db \
JWT_SECRET=dev-secret-change-me node index.js
```

For the frontend: `cd frontend && npm install && npm run dev` and point
`frontend/lib/api.ts` at your gateway, or keep using Compose (recommended).

---

## 11. Deploying to the cloud

The app is a set of stateless containers plus a managed database, so it maps
cleanly to any container platform.

### Option A — AWS (ECS Fargate + RDS)

1. **Push images** to Amazon ECR (one repository per service, plus frontend/nginx).
2. **Create an RDS for PostgreSQL** instance and the five databases
   (`users_db`, `courses_db`, `events_db`, `notifications_db`, `ai_db`).
3. **Create an ECS cluster** (Fargate). Add one task definition + service per
   container. Set environment variables (`DATABASE_URL`, `JWT_SECRET`,
   `INTERNAL_API_KEY`, service URLs via Cloud Map/service discovery).
4. **Application Load Balancer** in front of `nginx` (port 80). Register the
   frontend and API through the same listener.
5. Security groups: ALB → services; services → RDS (5432) only.

> Simpler single-VM alternative: launch one EC2 instance, install Docker, clone the
> repo, run `docker compose up -d --build`, and open port 8080 in the security group.

### Option B — Azure (Container Apps + Azure Database for PostgreSQL)

1. **Build & push** images to Azure Container Registry.
2. **Create Azure Database for PostgreSQL Flexible Server**, then the five databases.
3. **Create a Container Apps Environment**, deploy each image as a Container App
   with environment variables; internal services get internal ingress, `nginx`
   and `frontend` get external ingress.
4. **Configure ingress** on the gateway app and expose it publicly.

### Deployment checklist

- [ ] Strong `JWT_SECRET` and `INTERNAL_API_KEY`.
- [ ] Managed Postgres instead of the containerised one.
- [ ] Database init/migrations run on first boot (services self-create tables).
- [ ] Health checks wired to the platform (`/health`).
- [ ] HTTPS terminated at the load balancer / ingress.
- [ ] Secrets stored in a secret manager (AWS Secrets Manager / Azure Key Vault).
- [ ] Centralised logging (CloudWatch / Azure Monitor).
- [ ] CI/CD: build, test, push images, deploy on merge.

---

## 12. Design decisions (useful for your report)

- **Database-per-service** – each service owns its schema (`users_db`, …), limiting
  coupling and matching microservice best practice.
- **API gateway** – a single entry point hides internal topology, simplifies CORS,
  and gives a natural place for TLS and rate limiting.
- **Synchronous HTTP + internal key** – simple, observable service-to-service
  messaging for the notification fan-out. (An event broker such as RabbitMQ/Kafka
  is the natural next step for durability and decoupling.)
- **Shared JWT secret** – services verify tokens statelessly without calling the
  user service on every request. A production refinement is asymmetric keys (RS256)
  or an identity provider.
- **Graceful degradation** – the AI service falls back to a deterministic
  recommendation engine if the LLM is unavailable or unconfigured, so the demo
  always works offline.

### Possible extensions

- Message broker (RabbitMQ/Redis) for async notifications.
- Refresh tokens, password reset, OAuth/SSO.
- Pagination, search and file uploads (course materials).
- Observability: Prometheus + Grafana, OpenTelemetry tracing.
- Infrastructure as Code with Terraform and a CI/CD pipeline.

---

## 13. Troubleshooting

| Symptom | Fix |
| ------- | --- |
| `docker compose up` fails resolving service names | Ensure Docker Desktop is running; rebuild with `docker compose up -d --build`. |
| `postgres` keeps restarting | Another service may be using a stale volume; `docker compose down -v` then retry. |
| Frontend shows 502/504 | Services are still booting — wait ~30s; check `docker compose ps` and `docker compose logs`. |
| `email already registered` from seeder | Expected on re-runs; the seeder logs in instead. |
| AI shows `Fallback mode` | No key set. Add a free `GEMINI_API_KEY` to `.env`, then `docker compose up -d ai-service`. |
| AI says “LLM unavailable” | The key is set but rejected (invalid/quota/model). The reason is in the answer and in `docker compose logs ai-service`. |
| AI is slow or times out | The chosen model is overloaded. Keep `GEMINI_MODEL=gemini-flash-lite-latest` (default) or try `gemini-3.5-flash`; `gemini-3.8-flash` can be slow. |
| Tables missing | Services create them on startup; give them a few seconds and check logs. |
| Check a service directly | `docker compose exec course-service wget -qO- http://localhost:4002/health` |

---

## 14. Viva / defence quick answers

- **Why microservices?** Independent deployability and scaling per capability;
  each service owns its data and can be rewritten or scaled alone.
- **How does auth work?** `user-service` hashes passwords with bcrypt and issues a
  JWT; every service verifies the JWT locally with the shared secret.
- **How do services talk?** `course-service`/`event-service` call
  `notification-service` over HTTP using an internal API key; `ai-service` reads
  courses/events to build recommendations.
- **What makes it “AI”?** A recommendation engine that scores courses/events against
  the user’s interests and enrolled modules, plus a chatbot with optional LLM
  back-end.
- **How is it cloud-ready?** All components are stateless containers with health
  checks and env-based config, deployed behind a load balancer with a managed
  Postgres — the standard container-platform pattern on AWS/Azure.
- **What would you improve?** Async messaging, IaC, observability, and stronger
  identity (OAuth/refresh tokens).

---

## 15. License

Educational coursework project. Use and adapt freely for your own learning.
