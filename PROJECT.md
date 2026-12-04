# CampusConnect AI — Complete Project Description

> A cloud-ready **microservices** platform for a university campus, built as a Masters
> coursework project. Students discover courses, enroll, join events, receive
> notifications, and get AI-powered recommendations. Lecturers manage courses and
> events. The whole system is containerised and designed to be deployed to **AWS** or
> **Azure**.

This single document explains the project end-to-end: the problem, the features, the
architecture, the data model, the technology, how to run it, how it deploys to the
cloud, and the talking points for a defence/viva.

---

## Table of contents

1. [Elevator pitch](#1-elevator-pitch)
2. [Problem and motivation](#2-problem-and-motivation)
3. [Users and features](#3-users-and-features)
4. [System architecture](#4-system-architecture)
5. [Microservices breakdown](#5-microservices-breakdown)
6. [Data model](#6-data-model)
7. [Key user journeys](#7-key-user-journeys)
8. [The AI service explained](#8-the-ai-service-explained)
9. [Technology stack](#9-technology-stack)
10. [API overview](#10-api-overview)
11. [Frontend and UI/UX](#11-frontend-and-uiux)
12. [Running the project](#12-running-the-project)
13. [Cloud deployment](#13-cloud-deployment)
14. [Design decisions and trade-offs](#14-design-decisions-and-trade-offs)
15. [Security considerations](#15-security-considerations)
16. [Verification checklist](#16-verification-checklist)
17. [Future work](#17-future-work)
18. [Glossary](#18-glossary)
19. [Viva / defence Q&A](#19-viva--defence-qa)

---

## 1. Elevator pitch

Campus life is fragmented: course information sits in one system, events in another,
notifications in email, and there is no personalised guidance. **CampusConnect AI**
unifies these into one modern web platform. It is implemented as **six independent
services** behind an **API gateway**, each owning its own database, plus an **AI
service** that recommends courses/events and answers questions in a chatbot. Because
every component is a stateless container, the same system runs locally with Docker
Compose and scales in the cloud on AWS or Azure.

**One sentence:** *CampusConnect AI is a cloud-native, AI-assisted campus platform built
as containerised microservices with independent databases, authentication, notifications,
and recommender/chatbot capabilities.*

---

## 2. Problem and motivation

Typical university tools are monolithic, siloed and impersonal. Students must juggle
portals to find courses, register for events, and keep track of changes. Lecturers lack a
simple way to publish courses and events that instantly reach students.

This project addresses those problems while demonstrating **modern software
architecture**:

- **Separation of concerns** — each business capability is its own service.
- **Independent scalability** — the AI or notification service can scale without
  touching course or user data.
- **Cloud readiness** — stateless containers + managed database = a standard
  cloud-native deployment.
- **A real AI angle** — personalised recommendations and a conversational assistant,
  not just a CRUD app.

---

## 3. Users and features

The platform has two self-service roles (**student**, **lecturer**) plus an internal
**admin** role reserved for seeding/administration.

### Students can
- Register and sign in securely (JWT sessions).
- Browse and **search** the course catalog, filter by category, open course details.
- **Enroll** in courses (capacity-aware — full courses reject new enrollments).
- Browse and search campus **events**, filter by category, and **RSVP**.
- Receive **automatic notifications** when they enroll or RSVP.
- Read, filter and mark notifications as read (single or all).
- Get **AI recommendations** for courses and events.
- Chat with the **campus AI assistant**.
- Edit their **profile** (name, department, bio).

### Lecturers can
- Everything a student can do, **plus**:
- **Create courses** (title, code, category, credits, capacity, schedule, description).
- **Create events** (title, category, location, capacity, date/time, description).
- See enrollment/RSVP counts and capacity utilisation.

### The system does automatically
- Creates separate databases per service on first boot.
- Creates tables on service startup (self-initialising services).
- Notifies users when an enrollment or RSVP happens (service-to-service call).
- Recommends content based on interests and previously enrolled courses.
- Falls back to a deterministic AI engine when no LLM key is configured.

---

## 4. System architecture

```
                         ┌───────────────────────────────┐
                         │          Browser (UI)         │
                         │   Next.js + React (TypeScript)│
                         └───────────────┬───────────────┘
                                         │ http://localhost:8080
                         ┌───────────────▼───────────────┐
                         │        Nginx API Gateway       │
                         │  /api/* routing + frontend proxy│
                         └──┬────────┬────────┬────────┬──┘
        ┌───────────────────┘        │        │        └────────────────────┐
        ▼                            ▼        ▼                             ▼
┌───────────────┐          ┌───────────────┐ ┌───────────────┐    ┌──────────────────┐
│ user-service  │          │course-service │ │ event-service │    │notification-     │
│   :4001       │          │   :4002       │ │   :4003       │    │service :4004     │
│ auth · JWT    │          │ courses +     │ │ events +      │    │ in-app alerts    │
│ profiles      │          │ enrollments   │ │ RSVPs         │    │                  │
└──────┬────────┘          └──────┬────────┘ └──────┬────────┘    └────────┬─────────┘
       │                          │   notify (HTTP) │   notify (HTTP)       │
       │                          └────────────────►└──────────────────────►│
       ▼                          ▼                  ▼                      ▼
┌──────────────────────────────────────────────────────────────────────────────────┐
│                    PostgreSQL 16  —  database-per-service                         │
│  users_db    courses_db    events_db    notifications_db    ai_db                 │
└──────────────────────────────────────────────────────────────────────────────────┘

                          ┌───────────────────────────┐
                          │       ai-service          │  FastAPI :8000
                          │ reads course/event data   │  recommendations + chatbot
                          │ + owns ai_db chat history │  (optional Gemini/OpenAI)
                          └───────────────────────────┘
```

**Why an API gateway?** The browser only talks to Nginx on port 8080. Nginx routes each
`/api/<resource>` prefix to the owning service and serves the Next.js frontend at `/`.
This gives a single public entry point, hides internal topology, centralises TLS, and
avoids cross-origin issues.

**Why database-per-service?** Each service owns its data (`users_db`, `courses_db`,
`events_db`, `notifications_db`, `ai_db`). This is the canonical microservices pattern:
services are loosely coupled and can evolve their schemas independently.

---

## 5. Microservices breakdown

| Service | Responsibility | Database | Key tech |
| --- | --- | --- | --- |
| **user-service** | Registration, login, password hashing, JWT issuance, profiles | `users_db` | Node.js, Express, bcrypt, jsonwebtoken |
| **course-service** | Courses, search/filter, enrollments, capacity checks, notifies on enroll | `courses_db` | Node.js, Express |
| **event-service** | Events, search/filter, RSVPs, capacity checks, notifies on RSVP | `events_db` | Node.js, Express |
| **notification-service** | In-app notifications; internal API for other services; read state | `notifications_db` | Node.js, Express |
| **ai-service** | Recommendations from course/event data; chatbot with optional LLM; persists chat history | `ai_db` | Python, FastAPI, asyncpg, httpx, PyJWT |
| **frontend** | Web UI for all roles | *(stateless)* | Next.js 14, React, TypeScript |
| **nginx** | API gateway + static/UI proxy | – | Nginx |
| **postgres** | Shared database engine, isolated logical DBs | all five | PostgreSQL 16 |

All Node services follow the same template: `index.js`, `package.json`, `Dockerfile`,
`.dockerignore`. Each installs only its own dependencies, connects to its own database,
creates its tables on startup, and exposes a `/health` endpoint.

---

## 6. Data model

Each service owns one or two tables. Relationships *across* services are by **ID only**
(no cross-database foreign keys), which keeps services decoupled.

### `users_db.users`
| Column | Type | Notes |
| --- | --- | --- |
| id | UUID (PK) | generated server-side |
| name | TEXT | |
| email | TEXT UNIQUE | lower-cased |
| password_hash | TEXT | bcrypt |
| role | TEXT | `student` \| `lecturer` \| `admin` |
| department | TEXT | e.g. "MSc Computer Science" |
| bio | TEXT | |
| created_at | TIMESTAMPTZ | |

### `courses_db.courses`
| Column | Type | Notes |
| --- | --- | --- |
| id | UUID (PK) | |
| title | TEXT | |
| code | TEXT | e.g. CS501 |
| description | TEXT | |
| credits | INT | default 3 |
| category | TEXT | e.g. Cloud, AI, Security |
| schedule | TEXT | e.g. "Mon & Wed · 10:00–12:00" |
| capacity | INT | default 30 |
| lecturer_id | UUID | id from user-service |
| lecturer_name | TEXT | denormalised for display |
| created_at | TIMESTAMPTZ | |

### `courses_db.enrollments`
| Column | Type | Notes |
| --- | --- | --- |
| id | UUID (PK) | |
| course_id | UUID → courses.id | cascade delete |
| user_id | UUID | from user-service |
| created_at | TIMESTAMPTZ | |
| | | **UNIQUE(course_id, user_id)** prevents duplicates |

### `events_db.events`
| Column | Type | Notes |
| --- | --- | --- |
| id | UUID (PK) | |
| title | TEXT | |
| description | TEXT | |
| location | TEXT | |
| category | TEXT | Workshop, Seminar, Hackathon… |
| capacity | INT | default 100 |
| starts_at | TIMESTAMPTZ | |
| created_by / created_by_name | UUID / TEXT | |
| created_at | TIMESTAMPTZ | |

### `events_db.rsvps`
| Column | Type | Notes |
| --- | --- | --- |
| id | UUID (PK) | |
| event_id | UUID → events.id | cascade delete |
| user_id | UUID | from user-service |
| created_at | TIMESTAMPTZ | |
| | | **UNIQUE(event_id, user_id)** |

### `notifications_db.notifications`
| Column | Type | Notes |
| --- | --- | --- |
| id | UUID (PK) | |
| user_id | UUID | recipient |
| type | TEXT | `enrollment`, `rsvp`, `info` |
| title / message | TEXT | |
| read | BOOLEAN | default false |
| created_at | TIMESTAMPTZ | |

### `ai_db.conversations`
| Column | Type | Notes |
| --- | --- | --- |
| id | UUID (PK) | |
| user_id | UUID | owner (from the JWT subject) |
| title | TEXT | derived from the first message |
| created_at / updated_at | TIMESTAMPTZ | list sorted by `updated_at` |

### `ai_db.chat_messages`
| Column | Type | Notes |
| --- | --- | --- |
| id | UUID (PK) | |
| user_id | UUID | owner (taken from the JWT subject) |
| conversation_id | UUID → conversations.id | thread this message belongs to |
| role | TEXT | `user` or `assistant` |
| content | TEXT | message text |
| created_at | TIMESTAMPTZ | loaded oldest-first |

> **Entity relationships:** `courses 1—N enrollments`, `events 1—N rsvps`,
> `users 1—N notifications`, and `users 1—N conversations → 1—N chat_messages`.
> Course `lecturer_id`, enrollment `user_id` and chat `user_id` reference the
> user-service logically, not physically, preserving service independence.

---

## 7. Key user journeys

### A. Registration and login
1. User submits name/email/password (+ optional role and department) at `/register`.
2. `user-service` hashes the password with bcrypt and inserts the user.
3. It signs a **JWT** `{ sub, email, role, name }` and returns it.
4. The frontend stores the token and sends it as `Authorization: Bearer <token>`
   on every protected request. Every service verifies it locally with the shared secret.

### B. Enroll in a course (and get notified)
1. Student clicks **Enroll** on a course (`POST /api/courses/:id/enroll`).
2. `course-service` verifies the JWT, checks the course exists and is **not full**.
3. It inserts the enrollment (unique constraint blocks duplicates).
4. It calls `notification-service` internally
   (`POST /api/notifications` with header `x-internal-key`).
5. `notification-service` stores an alert.
6. The student's **Notifications** page and the unread badge update.

### C. RSVP to an event
Same pattern as enrollment, but through `event-service` → `notification-service`,
producing an `rsvp` notification.

### D. AI recommendations
1. The frontend calls `POST /api/ai/recommend` (sending the user's token).
2. `ai-service` fetches all courses and events from the other services, and the user's
   enrollments (using the forwarded token).
3. It scores courses/events against the user's interests and enrolled-course titles.
4. It returns ranked lists with a human-readable reason for each pick.

### E. Chatbot
1. User asks a question (`POST /api/ai/chat`).
2. `ai-service` builds context from live course/event data.
3. If a `GEMINI_API_KEY` (free tier) or `OPENAI_API_KEY` is set it calls that LLM;
   otherwise it uses a deterministic rule-based responder. Either way the demo works
   offline.

---

## 8. The AI service explained

The AI service is deliberately two-layered so it is **always demonstrable**:

**Layer 1 — Recommendation engine (always on).**
- Pulls live courses and events from `course-service` and `event-service`.
- Builds a list of interest keywords from the request plus the titles/descriptions/
  categories of courses the user already enrolled in.
- Scores each candidate by counting keyword matches in its title, description, code,
  category and schedule (a lightweight content-based recommender).
- Returns the top-N courses and top-3 events, each with a `reason` string
  (e.g. *"Matches your interests (3 keyword matches)"*).

**Layer 2 — LLM chatbot (optional).**
- If a key is present, the chatbot sends the user message plus a compact summary of real
  campus data (and the last 10 turns) to an LLM. **Google Gemini is preferred** because it
  has a free tier (`GEMINI_API_KEY`); OpenAI (`OPENAI_API_KEY`) is also supported.
- If no key is set, or the call fails, it falls back to a rule-based responder that still
  answers questions about courses and events using live data.
- On failure the real provider error (invalid key, quota, model, network) is logged **and**
  appended to the answer as `(LLM unavailable: ...)`, so misconfiguration is obvious.

**Chat history.** The chatbot works like ChatGPT/Gemini with **multiple conversation
threads**: a sidebar lists past chats, and each thread is stored in `ai_db.conversations`
with its messages in `ai_db.chat_messages`. The UI can start a new chat
(`POST /api/ai/conversations`), open any thread
(`GET /api/ai/conversations/{id}/messages`), and delete one
(`DELETE /api/ai/conversations/{id}`); the chat endpoint creates a thread lazily when none
is supplied and returns its `conversation_id` and `title`. The legacy
`GET/DELETE /api/ai/history` endpoints remain for the most-recent thread. The UI also
calls `GET /api/ai/status` to show **Online**/**Offline**. When an LLM is configured, the
**last 10 turns of that thread are sent with each request**, giving the model real
conversational continuity.

This design means: **no API key is required to run and grade the project**, but the
system demonstrates genuine LLM integration when a key is supplied.

**To enable the LLM for free:** create a Gemini key at
<https://aistudio.google.com/app/apikey>, put it in `.env` (`GEMINI_API_KEY=...`), and run
`docker compose up -d ai-service` so the container picks up the new environment.

> **Model choice:** the default `gemini-flash-lite-latest` is fast and has a generous free
> quota. `gemini-3.5-flash` also responds quickly if you want a stronger model;
> `gemini-3.8-flash` can be very slow under load. Transient `429`/`5xx` responses and
> network timeouts are retried automatically.

**Possible improvements:** vector embeddings, collaborative filtering, streaming
responses, and summarising very long conversations to stay within the context window.

---

## 9. Technology stack

| Layer | Choice | Why |
| --- | --- | --- |
| Frontend | **Next.js 14 / React 18 / TypeScript** | Modern app-router UI, strong DX, easy containerisation |
| Node services | **Node.js 20 + Express + `pg`** | Lightweight, fast to build, huge ecosystem |
| AI service | **Python 3.11 + FastAPI + httpx** | First-class for AI/LLM work, async HTTP |
| Auth | **JWT + bcryptjs** | Stateless auth, secure password storage |
| Database | **PostgreSQL 16** | Reliable relational DB; one logical DB per service |
| Gateway | **Nginx** | Simple, proven reverse proxy / API gateway |
| Orchestration | **Docker + Docker Compose** | One command to run the whole system |
| Cloud | **AWS ECS/Fargate + RDS** or **Azure Container Apps + Azure DB for PostgreSQL** | Direct mapping of containers + managed DB |

---

## 10. API overview

All calls go through the gateway at `http://localhost:8080`. Protected routes require
`Authorization: Bearer <token>`.

### Auth / users — `user-service`
| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | – | Create account, returns JWT |
| POST | `/api/auth/login` | – | Sign in, returns JWT |
| GET | `/api/auth/me` | ✔ | Current profile |
| PATCH | `/api/auth/me` | ✔ | Update name / department / bio |
| GET | `/api/users/:id` | – | Public profile lookup |

### Courses — `course-service`
| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/courses?q=&category=` | – | List with search/filter + enrolled counts |
| GET | `/api/courses/mine/created` | lecturer/admin | Courses I created |
| GET | `/api/courses/:id` | – | Course details + enrolled count |
| POST | `/api/courses` | lecturer/admin | Create course |
| POST | `/api/courses/:id/enroll` | ✔ | Enroll (capacity-aware) |
| DELETE | `/api/courses/:id/enroll` | ✔ | Unenroll |
| GET | `/api/enrollments/mine` | ✔ | My enrolled courses |

### Events — `event-service`
| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/events?q=&category=` | – | List with search/filter + RSVP counts |
| GET | `/api/events/:id` | – | Event details + RSVP count |
| POST | `/api/events` | lecturer/admin | Create event |
| POST | `/api/events/:id/rsvp` | ✔ | RSVP (capacity-aware) |
| GET | `/api/rsvps/mine` | ✔ | My RSVPs |

### Notifications — `notification-service`
| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/notifications` | ✔ | My notifications |
| GET | `/api/notifications/unread-count` | ✔ | Unread badge count |
| PATCH | `/api/notifications/:id/read` | ✔ | Mark one read |
| PATCH | `/api/notifications/read-all` | ✔ | Mark all read |
| POST | `/api/notifications` | internal key | Create notification (services only) |

### AI — `ai-service`
| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/ai/recommend` | Personalised course/event recommendations |
| POST | `/api/ai/chat` | Chat answer; creates a thread if needed, persists exchange |
| GET | `/api/ai/conversations` | List the user's chat threads (most recent first) |
| POST | `/api/ai/conversations` | Create an empty chat thread |
| GET | `/api/ai/conversations/:id/messages` | Messages in one thread |
| DELETE | `/api/ai/conversations/:id` | Delete a thread and its messages |
| GET | `/api/ai/history` | Legacy: messages from the most recent thread |
| DELETE | `/api/ai/history` | Legacy: delete all of the user's threads |
| GET | `/api/ai/status` | Whether an LLM is configured (`llm`, `provider`, `model`) |

### Health
Every service exposes `GET /health` returning `{ "status": "ok", "service": "..." }`.

---

## 11. Frontend and UI/UX

The frontend is a polished, responsive **Next.js App Router** application with a modern
SaaS-style design system (custom CSS, no UI framework lock-in).

### Pages
| Route | Page | Highlights |
| --- | --- | --- |
| `/` | Landing | Gradient hero, feature grid, CTAs |
| `/login` | Sign in | Split auth layout with brand panel |
| `/register` | Sign up | Role + department selection |
| `/dashboard` | Overview | Welcome hero, 4 stat cards, your courses, upcoming events, recent notifications, AI promo |
| `/courses` | Catalog | Search, category chips, course cards with capacity bars, enroll, create (lecturer) |
| `/courses/[id]` | Course detail | Full info, schedule, lecturer, seats remaining, enroll |
| `/events` | Events | Search, category chips, date tiles, RSVP, create (lecturer) |
| `/notifications` | Inbox | All/unread filters, mark one/all read, unread badge |
| `/assistant` | AI | Recommendations (with interests input) + live chatbot |
| `/profile` | Profile | Edit name/department/bio, stats, logout |

### UI/UX features
- **App shell** with a fixed dark sidebar, sticky top bar, avatar and notification bell.
- **Responsive**: sidebar collapses into a drawer on mobile.
- **Design system**: consistent tokens for colours, radii, shadows, buttons, inputs,
  badges, cards, modals, alerts, skeletons and empty states.
- **Feedback everywhere**: loading spinners, success/error alerts, disabled/busy
  buttons, empty states, capacity bars, unread indicators.
- **Accessible basics**: semantic labels on form fields, button titles, keyboard
  submit (Enter) in the chatbot.

The UI talks to the backend through a single typed fetch wrapper (`frontend/lib/api.ts`)
that automatically attaches the JWT and normalises errors.

---

## 12. Running the project

### Prerequisites
- Docker + Docker Compose (Docker Desktop on macOS/Windows).
- Port **8080** free.
- Optional: Python 3 to run the demo seeder (already on macOS/Linux).

### Steps
```bash
# from the project root
cp .env.example .env          # optional (defaults work)

docker compose up -d --build  # build & start everything

python3 scripts/seed.py       # create demo users, courses and events

# open http://localhost:8080
```

### Demo accounts created by the seeder
| Role | Email | Password |
| --- | --- | --- |
| Lecturer | `lecturer@campus.edu` | `password123` |
| Student | `student@campus.edu` | `password123` |

### Useful commands
```bash
docker compose ps                       # status
docker compose logs -f course-service   # tail a service
docker compose down                     # stop (keep DB)
docker compose down -v                  # stop and wipe DB
```

### Configuration (`.env`)
| Variable | Purpose | Default |
| --- | --- | --- |
| `JWT_SECRET` | Signs/verifies tokens | `dev-secret-change-me` |
| `INTERNAL_API_KEY` | Guards service-to-service notification calls | `internal-dev-key` |
| `GEMINI_API_KEY` | Optional free LLM for the chatbot (preferred) | empty (fallback engine) |
| `GEMINI_MODEL` | Gemini model name | `gemini-flash-lite-latest` |
| `OPENAI_API_KEY` | Optional paid LLM (used only if Gemini is empty) | empty |
| `OPENAI_MODEL` | OpenAI model name | `gpt-4o-mini` |

> If you previously ran an older version, run `docker compose down -v` once so the new
> columns and databases are created cleanly.

---

## 13. Cloud deployment

The system is stateless containers + a managed database, so it maps to any container
platform.

### AWS (ECS Fargate + RDS + ALB)
1. Push each service image to **Amazon ECR**.
2. Create **RDS for PostgreSQL**; create the five databases.
3. Create an **ECS Fargate** cluster; one task definition + service per container.
   Inject env vars (`DATABASE_URL`, `JWT_SECRET`, `INTERNAL_API_KEY`, service URLs via
   Cloud Map/service discovery).
4. Put an **Application Load Balancer** in front of `nginx`; expose port 80/443.
5. Security groups: ALB → services → RDS only.
6. Store secrets in **AWS Secrets Manager**; logs in **CloudWatch**.

*Simplest alternative:* a single **EC2** instance with Docker + `docker compose up -d`.

### Azure (Container Apps + Azure Database for PostgreSQL)
1. Push images to **Azure Container Registry**.
2. Create **Azure Database for PostgreSQL Flexible Server**; create the five databases.
3. Create a **Container Apps Environment**; deploy each image as a Container App.
   Internal services get internal ingress; `nginx`/`frontend` get external ingress.
4. Configure ingress on the gateway app and expose it publicly.
5. Use **Azure Key Vault** for secrets and **Azure Monitor** for logs.

### Deployment checklist
- [ ] Strong `JWT_SECRET` and `INTERNAL_API_KEY`.
- [ ] Managed PostgreSQL instead of the container.
- [ ] HTTPS terminated at the load balancer / ingress.
- [ ] Health checks wired to the platform (`/health`).
- [ ] Centralised logging and metrics.
- [ ] CI/CD (build → test → push → deploy).

---

## 14. Design decisions and trade-offs

| Decision | Rationale | Trade-off / next step |
| --- | --- | --- |
| **Database-per-service** | Loose coupling, independent schemas | No cross-service joins; data duplication (e.g. `lecturer_name`) |
| **API gateway (Nginx)** | Single entry point, simple CORS/TLS, hides topology | Must keep routes in sync with services |
| **Shared JWT secret** | Services verify tokens with no extra call | Rotating secrets affects all; RS256/IdP is stronger |
| **Synchronous HTTP for notifications** | Simple and observable for a coursework scope | A message broker (RabbitMQ/Kafka) is more resilient/decoupled |
| **Content-based recommender** | Works with zero external dependencies or cost | Collaborative filtering/embeddings would be more accurate |
| **Tables self-created on startup** | Zero-setup local runs | Real projects need versioned migrations |
| **Denormalised display fields** | Fewer cross-service calls | Must be kept consistent on updates |

---

## 15. Security considerations

- **Passwords** are hashed with **bcrypt**; never stored or returned in plain text.
- **JWT** tokens are required for protected routes and verified per service.
- **Role-based access**: only `lecturer`/`admin` can create courses/events; users can
  only read/modify their own notifications and profile.
- **Self-registration** cannot create `admin` accounts.
- **Internal endpoints** (creating notifications) require a shared `x-internal-key`.
- **SQL injection** is prevented with parameterised queries (`$1, $2, …`).
- **Capacity checks** prevent over-enrollment.

For production: use HTTPS, rotate secrets, use a proper identity provider (RS256/OAuth),
add rate limiting at the gateway, and move secrets to a managed vault.

---

## 16. Verification checklist

Use this when demonstrating or marking the project:

- [ ] `docker compose up -d --build` brings every service to `running`.
- [ ] `python3 scripts/seed.py` creates demo data and prints two accounts.
- [ ] Landing → register a student → dashboard loads.
- [ ] Courses page shows the catalog; search and category filters work.
- [ ] Enrolling increments the count and creates a **notification**.
- [ ] Notifications page shows unread items; mark-one and mark-all work.
- [ ] Events page: RSVP works and creates a notification.
- [ ] Course detail page shows schedule, lecturer and seats remaining.
- [ ] AI assistant returns recommendations; chatbot answers "courses" / "events".
- [ ] Lecturers can create courses/events (buttons appear only for that role).
- [ ] Profile edits persist after reload.
- [ ] `docker compose ps` shows all services healthy; `/health` responds inside network.

---

## 17. Future work

- Replace synchronous notifications with an **event broker** (RabbitMQ/Kafka).
- Add **refresh tokens**, password reset, and OAuth/SSO.
- **File uploads** for course materials; pagination and richer search.
- **Observability**: Prometheus + Grafana, OpenTelemetry tracing.
- **Infrastructure as Code** (Terraform) and a CI/CD pipeline.
- **Embeddings-based** recommender and streaming chatbot responses.
- Automated **integration tests** and API contract tests.

---

## 18. Glossary

| Term | Meaning |
| --- | --- |
| **Microservice** | A small, independently deployable service owning one business capability. |
| **API Gateway** | Single entry point that routes requests to internal services. |
| **JWT** | JSON Web Token; a signed stateless auth token. |
| **Database-per-service** | Each service has its own database/schema. |
| **Container** | A packaged, isolated runtime for a service (Docker). |
| **Stateless** | The service keeps no session state locally; scales horizontally. |
| **LLM** | Large Language Model used by the chatbot. |
| **Recommender** | Algorithm that suggests relevant courses/events. |

---

## 19. Viva / defence Q&A

**Q: Why did you use microservices instead of a monolith?**
A: To separate concerns and scale capabilities independently. Course, event,
notification and AI workloads have different scaling and change patterns. Database-per-
service keeps them loosely coupled, and the API gateway gives a single clean entry point.

**Q: How does authentication work across services?**
A: `user-service` hashes passwords with bcrypt and issues a signed JWT. Every service
verifies that JWT locally with the shared secret, so no per-request call to the user
service is needed. Roles in the token drive authorisation.

**Q: How do services communicate?**
A: Synchronously over HTTP. `course-service` and `event-service` call
`notification-service` using an internal API key; `ai-service` reads courses and events
to build recommendations. The next step would be an event broker for resilience.

**Q: What makes it AI?**
A: A content-based recommender that scores courses/events against the user's interests
and enrolled modules, plus a chatbot that uses live campus data and can call an LLM when
a key is configured. It degrades gracefully without any external API.

**Q: How is it cloud-native?**
A: Every component is a stateless container with health checks and env-based config,
behind a load balancer with a managed PostgreSQL — the standard pattern for AWS ECS or
Azure Container Apps.

**Q: How is data integrity ensured?**
A: Unique constraints prevent duplicate enrollments/RSVPs, foreign keys with cascade
deletes keep enrollments/RSVPs consistent with their course/event, and capacity checks
prevent overbooking.

**Q: What would you improve with more time?**
A: Asynchronous messaging, IaC (Terraform), observability, stronger identity
(OAuth/RS256/refresh tokens), and an embeddings-based recommender.

---

*End of project description. For the quick-start, see `README.md`.*
