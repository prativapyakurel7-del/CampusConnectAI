import asyncio
import os
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import List, Optional

import asyncpg
import httpx
import jwt
from fastapi import FastAPI, Header
from fastapi.responses import JSONResponse
from pydantic import BaseModel

COURSE_SERVICE_URL = os.getenv("COURSE_SERVICE_URL", "http://localhost:4002")
EVENT_SERVICE_URL = os.getenv("EVENT_SERVICE_URL", "http://localhost:4003")
DATABASE_URL = os.getenv(
    "DATABASE_URL", "postgres://postgres:postgres@localhost:5432/ai_db"
)
JWT_SECRET = os.getenv("JWT_SECRET", "dev-secret-change-me")
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "").strip()
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-flash-lite-latest")

pool: Optional[asyncpg.Pool] = None


async def _backfill_conversations(conn) -> None:
    """Wrap any pre-existing messages into a conversation per user."""
    rows = await conn.fetch(
        "SELECT user_id FROM chat_messages "
        "WHERE conversation_id IS NULL GROUP BY user_id"
    )
    for row in rows:
        conv_id = uuid.uuid4()
        await conn.execute(
            "INSERT INTO conversations (id, user_id, title, created_at, updated_at) "
            "SELECT $1, $2, $3, "
            "COALESCE(MIN(created_at), now()), COALESCE(MAX(created_at), now()) "
            "FROM chat_messages WHERE user_id = $2 AND conversation_id IS NULL",
            conv_id,
            row["user_id"],
            "Previous conversation",
        )
        await conn.execute(
            "UPDATE chat_messages SET conversation_id = $1 "
            "WHERE user_id = $2 AND conversation_id IS NULL",
            conv_id,
            row["user_id"],
        )


async def init_db() -> None:
    """Connect to the AI service's own database and create its tables."""
    global pool
    for _ in range(30):
        try:
            pool = await asyncpg.create_pool(DATABASE_URL, min_size=1, max_size=5)
            async with pool.acquire() as conn:
                await conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS conversations (
                        id UUID PRIMARY KEY,
                        user_id UUID NOT NULL,
                        title TEXT NOT NULL,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
                    )
                    """
                )
                await conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS chat_messages (
                        id UUID PRIMARY KEY,
                        user_id UUID NOT NULL,
                        conversation_id UUID,
                        role TEXT NOT NULL,
                        content TEXT NOT NULL,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
                    )
                    """
                )
                await conn.execute(
                    "ALTER TABLE chat_messages "
                    "ADD COLUMN IF NOT EXISTS conversation_id UUID"
                )
                await conn.execute(
                    "CREATE INDEX IF NOT EXISTS idx_chat_messages_user "
                    "ON chat_messages (user_id, created_at)"
                )
                await conn.execute(
                    "CREATE INDEX IF NOT EXISTS idx_chat_messages_conversation "
                    "ON chat_messages (conversation_id, created_at)"
                )
                await conn.execute(
                    "CREATE INDEX IF NOT EXISTS idx_conversations_user "
                    "ON conversations (user_id, updated_at DESC)"
                )
                await _backfill_conversations(conn)
            print("ai-service chat history database ready")
            return
        except Exception as exc:  # noqa: BLE001
            print(f"ai-service waiting for database... {exc}")
            await asyncio.sleep(2)
    raise RuntimeError("could not initialise ai-service database")


@asynccontextmanager
async def lifespan(_: FastAPI):
    await init_db()
    yield
    if pool is not None:
        await pool.close()


app = FastAPI(title="CampusConnect AI Service", version="1.1.0", lifespan=lifespan)


class RecommendRequest(BaseModel):
    interests: Optional[List[str]] = []
    limit: Optional[int] = 5


class ChatRequest(BaseModel):
    message: str
    conversation_id: Optional[str] = None


class ConversationCreate(BaseModel):
    title: Optional[str] = None


def parse_uuid(value) -> Optional[uuid.UUID]:
    try:
        return uuid.UUID(str(value))
    except (ValueError, TypeError, AttributeError):
        return None


def make_title(message: str) -> str:
    text = " ".join((message or "").split())
    if len(text) > 60:
        return text[:60] + "…"
    return text or "New chat"


def user_id_from_header(authorization: Optional[str]) -> Optional[str]:
    """Decode the shared JWT and return the user's id (subject)."""
    if not authorization:
        return None
    token = (
        authorization[7:]
        if authorization.lower().startswith("bearer ")
        else authorization
    )
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
        subject = payload.get("sub")
        return str(subject) if subject else None
    except Exception as exc:  # noqa: BLE001
        print(f"ai-service token error: {exc}")
        return None


async def fetch_list(url: str, authorization: Optional[str] = None) -> list:
    """Fetch a JSON list from another service; degrade gracefully on failure."""
    headers = {}
    if authorization:
        headers["Authorization"] = authorization
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.get(url, headers=headers)
            response.raise_for_status()
            data = response.json()
            return data if isinstance(data, list) else []
    except Exception as exc:  # noqa: BLE001
        print(f"ai-service could not reach {url}: {exc}")
        return []


def keyword_score(text: str, keywords: List[str]) -> int:
    haystack = (text or "").lower()
    score = 0
    for keyword in keywords:
        keyword = (keyword or "").strip().lower()
        if keyword and keyword in haystack:
            score += 1
    return score


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "service": "ai-service"}


def llm_config() -> tuple:
    """Pick the configured LLM. Gemini is preferred (free tier), then OpenAI."""
    if GEMINI_API_KEY:
        return "gemini", GEMINI_MODEL
    if OPENAI_API_KEY:
        return "openai", OPENAI_MODEL
    return "fallback", None


@app.get("/api/ai/status")
def ai_status() -> dict:
    """Lets the UI show whether a real LLM is configured."""
    provider, model = llm_config()
    return {
        "provider": provider,
        "llm": provider != "fallback",
        "model": model,
    }


@app.post("/api/ai/recommend")
async def recommend(
    req: RecommendRequest, authorization: Optional[str] = Header(None)
) -> dict:
    courses = await fetch_list(f"{COURSE_SERVICE_URL}/api/courses")
    events = await fetch_list(f"{EVENT_SERVICE_URL}/api/events")

    enrolled: list = []
    if authorization:
        enrolled = await fetch_list(
            f"{COURSE_SERVICE_URL}/api/enrollments/mine", authorization
        )
    enrolled_ids = {c.get("id") for c in enrolled}

    interests = [i for i in (req.interests or []) if i]
    interest_keywords = list(interests)
    for course in enrolled:
        interest_keywords.append(course.get("title", ""))
        interest_keywords.append(course.get("description", ""))
        interest_keywords.append(course.get("category", ""))

    scored_courses = []
    for course in courses:
        if course.get("id") in enrolled_ids:
            continue
        text = " ".join(
            [
                str(course.get("title", "")),
                str(course.get("description", "")),
                str(course.get("code", "")),
                str(course.get("category", "")),
                str(course.get("schedule", "")),
            ]
        )
        score = keyword_score(text, interest_keywords)
        if score > 0:
            reason = f"Matches your interests ({score} keyword match{'es' if score > 1 else ''})"
        else:
            reason = "Explore something new on campus"
        scored_courses.append({**course, "score": score, "reason": reason})

    scored_courses.sort(key=lambda c: c["score"], reverse=True)
    top_courses = scored_courses[: (req.limit or 5)]

    scored_events = []
    for event in events:
        text = (
            f"{event.get('title', '')} {event.get('description', '')} "
            f"{event.get('category', '')} {event.get('location', '')}"
        )
        score = keyword_score(text, interest_keywords)
        reason = (
            f"Related to your interests ({score} match{'es' if score > 1 else ''})"
            if score > 0
            else "Popular campus event"
        )
        scored_events.append({**event, "score": score, "reason": reason})
    scored_events.sort(key=lambda e: e["score"], reverse=True)
    top_events = scored_events[:3]

    return {"interests": interests, "courses": top_courses, "events": top_events}


@app.get("/api/ai/conversations")
async def list_conversations(authorization: Optional[str] = Header(None)):
    """List the signed-in user's chat threads, most recent first."""
    uid = parse_uuid(user_id_from_header(authorization))
    if not uid:
        return JSONResponse(status_code=401, content={"error": "unauthorized"})
    if pool is None:
        return []
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT c.id, c.title, c.created_at, c.updated_at,
                   (SELECT count(*) FROM chat_messages m
                    WHERE m.conversation_id = c.id) AS message_count
            FROM conversations c
            WHERE c.user_id = $1
            ORDER BY c.updated_at DESC
            """,
            uid,
        )
    return [
        {
            "id": str(row["id"]),
            "title": row["title"],
            "message_count": row["message_count"],
            "created_at": row["created_at"].isoformat(),
            "updated_at": row["updated_at"].isoformat(),
        }
        for row in rows
    ]


@app.post("/api/ai/conversations")
async def create_conversation(
    req: ConversationCreate, authorization: Optional[str] = Header(None)
):
    """Create an empty chat thread (the chat endpoint also creates them lazily)."""
    uid = parse_uuid(user_id_from_header(authorization))
    if not uid:
        return JSONResponse(status_code=401, content={"error": "unauthorized"})
    conversation_id = uuid.uuid4()
    title = " ".join((req.title or "").split())[:80] or "New chat"
    if pool is not None:
        async with pool.acquire() as conn:
            await conn.execute(
                "INSERT INTO conversations (id, user_id, title) VALUES ($1, $2, $3)",
                conversation_id,
                uid,
                title,
            )
    return {"id": str(conversation_id), "title": title, "messages": []}


async def _conversation_messages(conversation_id) -> list:
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            "SELECT id, role, content, created_at FROM chat_messages "
            "WHERE conversation_id = $1 ORDER BY created_at ASC, id ASC",
            conversation_id,
        )
    return [
        {
            "id": str(row["id"]),
            "role": row["role"],
            "content": row["content"],
            "created_at": row["created_at"].isoformat(),
        }
        for row in rows
    ]


@app.get("/api/ai/conversations/{conversation_id}/messages")
async def conversation_messages(
    conversation_id: str, authorization: Optional[str] = Header(None)
):
    """Return all messages in one of the user's conversations."""
    uid = parse_uuid(user_id_from_header(authorization))
    if not uid:
        return JSONResponse(status_code=401, content={"error": "unauthorized"})
    cuid = parse_uuid(conversation_id)
    if not cuid or pool is None:
        return JSONResponse(status_code=404, content={"error": "not found"})
    async with pool.acquire() as conn:
        owned = await conn.fetchval(
            "SELECT 1 FROM conversations WHERE id = $1 AND user_id = $2",
            cuid,
            uid,
        )
    if not owned:
        return JSONResponse(status_code=404, content={"error": "not found"})
    return await _conversation_messages(cuid)


@app.delete("/api/ai/conversations/{conversation_id}")
async def delete_conversation(
    conversation_id: str, authorization: Optional[str] = Header(None)
):
    """Delete one of the user's conversations and its messages."""
    uid = parse_uuid(user_id_from_header(authorization))
    if not uid:
        return JSONResponse(status_code=401, content={"error": "unauthorized"})
    cuid = parse_uuid(conversation_id)
    if not cuid or pool is None:
        return JSONResponse(status_code=404, content={"error": "not found"})
    async with pool.acquire() as conn:
        owned = await conn.fetchval(
            "SELECT 1 FROM conversations WHERE id = $1 AND user_id = $2",
            cuid,
            uid,
        )
        if not owned:
            return JSONResponse(status_code=404, content={"error": "not found"})
        await conn.execute(
            "DELETE FROM chat_messages WHERE conversation_id = $1", cuid
        )
        await conn.execute("DELETE FROM conversations WHERE id = $1", cuid)
    return {"ok": True}


@app.get("/api/ai/history")
async def history(authorization: Optional[str] = Header(None)):
    """Legacy: messages from the most recent conversation."""
    uid = parse_uuid(user_id_from_header(authorization))
    if not uid:
        return JSONResponse(status_code=401, content={"error": "unauthorized"})
    if pool is None:
        return []
    async with pool.acquire() as conn:
        latest = await conn.fetchval(
            "SELECT id FROM conversations WHERE user_id = $1 "
            "ORDER BY updated_at DESC LIMIT 1",
            uid,
        )
    if not latest:
        return []
    return await _conversation_messages(latest)


@app.delete("/api/ai/history")
async def clear_history(authorization: Optional[str] = Header(None)):
    """Legacy: delete all of the user's conversations."""
    uid = parse_uuid(user_id_from_header(authorization))
    if not uid:
        return JSONResponse(status_code=401, content={"error": "unauthorized"})
    if pool is not None:
        async with pool.acquire() as conn:
            await conn.execute(
                "DELETE FROM chat_messages WHERE user_id = $1", uid
            )
            await conn.execute(
                "DELETE FROM conversations WHERE user_id = $1", uid
            )
    return {"ok": True}


async def persist_exchange(
    user_id: Optional[str],
    conversation_id: Optional[str],
    question: str,
    answer: str,
) -> None:
    """Store the user question and assistant answer under a conversation."""
    uid = parse_uuid(user_id)
    cuid = parse_uuid(conversation_id)
    if pool is None or not uid or not cuid:
        return
    try:
        now = datetime.now(timezone.utc)
        async with pool.acquire() as conn:
            await conn.executemany(
                "INSERT INTO chat_messages "
                "(id, user_id, conversation_id, role, content, created_at) "
                "VALUES ($1, $2, $3, $4, $5, $6)",
                [
                    (uuid.uuid4(), uid, cuid, "user", question, now),
                    (
                        uuid.uuid4(),
                        uid,
                        cuid,
                        "assistant",
                        answer,
                        now + timedelta(milliseconds=1),
                    ),
                ],
            )
            await conn.execute(
                "UPDATE conversations SET updated_at = $1 WHERE id = $2",
                now,
                cuid,
            )
    except Exception as exc:  # noqa: BLE001
        print(f"ai-service could not persist chat: {exc}")


async def recent_history(conversation_id: Optional[str], limit: int = 10) -> list:
    """Return the last few turns of this conversation for LLM context."""
    cuid = parse_uuid(conversation_id)
    if pool is None or not cuid:
        return []
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            "SELECT role, content FROM chat_messages WHERE conversation_id = $1 "
            "ORDER BY created_at DESC, id DESC LIMIT $2",
            cuid,
            limit,
        )
    return [{"role": row["role"], "content": row["content"]} for row in reversed(rows)]


@app.post("/api/ai/chat")
async def chat(req: ChatRequest, authorization: Optional[str] = Header(None)) -> dict:
    courses = await fetch_list(f"{COURSE_SERVICE_URL}/api/courses")
    events = await fetch_list(f"{EVENT_SERVICE_URL}/api/events")

    context = "Available courses:\n" + ("\n".join(
        f"- {c.get('title', '')} ({c.get('code', '')}) [{c.get('category', 'General')}]"
        for c in courses
    ) or "- none yet")
    context += "\n\nUpcoming events:\n" + ("\n".join(
        f"- {e.get('title', '')} at {e.get('location', '')}" for e in events
    ) or "- none yet")

    user_id = user_id_from_header(authorization)
    uid = parse_uuid(user_id)
    conversation_id: Optional[uuid.UUID] = None
    title: Optional[str] = None

    if uid and pool is not None:
        async with pool.acquire() as conn:
            requested = parse_uuid(req.conversation_id)
            if requested:
                title = await conn.fetchval(
                    "SELECT title FROM conversations "
                    "WHERE id = $1 AND user_id = $2",
                    requested,
                    uid,
                )
            if requested and title:
                conversation_id = requested
            else:
                conversation_id = uuid.uuid4()
                title = make_title(req.message)
                await conn.execute(
                    "INSERT INTO conversations (id, user_id, title) "
                    "VALUES ($1, $2, $3)",
                    conversation_id,
                    uid,
                    title,
                )

    provider, _ = llm_config()
    if provider != "fallback":
        try:
            prior = await recent_history(
                str(conversation_id) if conversation_id else None
            )
            if provider == "gemini":
                answer = await call_gemini(req.message, context, prior)
            else:
                answer = await call_openai(req.message, context, prior)
        except Exception as exc:  # noqa: BLE001
            # Surface the real reason (invalid key, quota, model, network...).
            detail = str(exc) or type(exc).__name__
            print(f"ai-service LLM error: {detail}")
            provider = "fallback"
            answer = (
                fallback_answer(req.message, courses, events)
                + f"\n\n(LLM unavailable: {detail})"
            )
    else:
        answer = fallback_answer(req.message, courses, events)

    await persist_exchange(
        user_id,
        str(conversation_id) if conversation_id else None,
        req.message,
        answer,
    )
    return {
        "answer": answer,
        "provider": provider,
        "conversation_id": str(conversation_id) if conversation_id else None,
        "title": title,
    }


def fallback_answer(message: str, courses: list, events: list) -> str:
    text = (message or "").lower()
    if "course" in text or "class" in text or "module" in text:
        lines = "\n".join(
            f"- {c.get('title', '')} ({c.get('code', '')})" for c in courses
        ) or "- No courses yet."
        return f"Here are the courses available right now:\n{lines}"
    if "event" in text or "workshop" in text or "seminar" in text:
        lines = "\n".join(
            f"- {e.get('title', '')} on {e.get('starts_at', 'TBD')}" for e in events
        ) or "- No events yet."
        return f"Here are the upcoming events:\n{lines}"
    return (
        "Hi! I'm your CampusConnect AI assistant. I can help you find courses, "
        "discover events and plan your studies. "
        f"There are currently {len(courses)} courses and {len(events)} events listed. "
        "Ask me about 'courses' or 'events'."
    )


async def call_openai(message: str, context: str, history: Optional[list] = None) -> str:
    messages = [
        {
            "role": "system",
            "content": (
                "You are CampusConnect AI, a helpful university assistant. "
                "Answer using this campus data:\n" + context
            ),
        }
    ]
    messages.extend(history or [])
    messages.append({"role": "user", "content": message})

    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(
            "https://api.openai.com/v1/chat/completions",
            headers={
                "Authorization": f"Bearer {OPENAI_API_KEY}",
                "Content-Type": "application/json",
            },
            json={
                "model": OPENAI_MODEL,
                "messages": messages,
                "temperature": 0.5,
            },
        )
        if response.status_code >= 400:
            # Includes the provider's explanation, e.g. invalid_api_key or quota.
            raise RuntimeError(
                f"OpenAI HTTP {response.status_code}: {response.text[:300]}"
            )
        data = response.json()
        return data["choices"][0]["message"]["content"]


async def call_gemini(message: str, context: str, history: Optional[list] = None) -> str:
    system = (
        "You are CampusConnect AI, a helpful university assistant. "
        "Answer using this campus data:\n" + context
    )
    contents = []
    for turn in history or []:
        role = "model" if turn.get("role") == "assistant" else "user"
        contents.append(
            {"role": role, "parts": [{"text": turn.get("content", "")}]}
        )
    contents.append({"role": "user", "parts": [{"text": message}]})

    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{GEMINI_MODEL}:generateContent"
    )
    last_error = "Gemini request failed"
    async with httpx.AsyncClient(timeout=25) as client:
        for attempt in range(2):
            try:
                response = await client.post(
                    url,
                    headers={
                        "x-goog-api-key": GEMINI_API_KEY,
                        "Content-Type": "application/json",
                    },
                    json={
                        "systemInstruction": {"parts": [{"text": system}]},
                        "contents": contents,
                        "generationConfig": {"temperature": 0.5},
                    },
                )
            except httpx.HTTPError as exc:
                # Timeouts / connection resets are common on the free tier.
                last_error = f"Gemini {type(exc).__name__}: {exc or 'request failed'}"
                if attempt == 0:
                    await asyncio.sleep(2)
                    continue
                break
            if response.status_code < 400:
                data = response.json()
                parts = data["candidates"][0]["content"]["parts"]
                return "".join(
                    part.get("text", "")
                    for part in parts
                    if not part.get("thought")
                )
            last_error = (
                f"Gemini HTTP {response.status_code}: {response.text[:300]}"
            )
            # Retry only transient overload/rate-limit responses.
            if response.status_code in (429, 500, 502, 503, 504) and attempt == 0:
                await asyncio.sleep(2)
                continue
            break
    raise RuntimeError(last_error)
