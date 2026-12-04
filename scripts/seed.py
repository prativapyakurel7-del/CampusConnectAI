#!/usr/bin/env python3
"""Seed CampusConnect AI with rich demo data.

Usage (after `docker compose up -d --build`):
    python3 scripts/seed.py

Only uses the Python standard library, so no extra installs are required.
"""
import json
import os
import sys
import urllib.error
import urllib.request

API_BASE = os.environ.get("API_BASE", "http://localhost:8080").rstrip("/")
PASSWORD = "password123"

DEMO_COURSES = [
    {
        "title": "Cloud Computing & DevOps",
        "code": "CS501",
        "category": "Cloud",
        "schedule": "Mon & Wed · 10:00–12:00",
        "description": "Containers, microservices, CI/CD and deploying to AWS and Azure.",
        "credits": 4,
        "capacity": 40,
    },
    {
        "title": "Artificial Intelligence",
        "code": "AI502",
        "category": "AI",
        "schedule": "Tue & Thu · 14:00–16:00",
        "description": "Search, machine learning, neural networks and large language models.",
        "credits": 4,
        "capacity": 50,
    },
    {
        "title": "Data Structures & Algorithms",
        "code": "CS401",
        "category": "Software",
        "schedule": "Mon & Fri · 09:00–11:00",
        "description": "Core algorithms, complexity analysis and problem-solving techniques.",
        "credits": 3,
        "capacity": 60,
    },
    {
        "title": "Cybersecurity Fundamentals",
        "code": "SEC503",
        "category": "Security",
        "schedule": "Wed · 16:00–19:00",
        "description": "Threat models, cryptography basics and secure system design.",
        "credits": 3,
        "capacity": 35,
    },
    {
        "title": "Modern Web Development",
        "code": "WEB404",
        "category": "Web",
        "schedule": "Tue & Thu · 10:00–12:00",
        "description": "Full-stack JavaScript, React, APIs and responsive user interfaces.",
        "credits": 4,
        "capacity": 45,
    },
    {
        "title": "Database Systems",
        "code": "DB405",
        "category": "Data",
        "schedule": "Fri · 13:00–16:00",
        "description": "Relational modelling, SQL, indexing, transactions and performance.",
        "credits": 3,
        "capacity": 55,
    },
]

DEMO_EVENTS = [
    {
        "title": "Cloud Native Workshop",
        "category": "Workshop",
        "location": "Lab 3",
        "description": "Hands-on lab deploying containers and microservices to the cloud.",
        "capacity": 30,
        "starts_at": "2027-01-15T10:00:00Z",
    },
    {
        "title": "AI Research Seminar",
        "category": "Seminar",
        "location": "Auditorium A",
        "description": "Student presentations on applied AI and machine learning projects.",
        "capacity": 120,
        "starts_at": "2027-01-22T14:00:00Z",
    },
    {
        "title": "Hackathon: Build for Campus",
        "category": "Hackathon",
        "location": "Innovation Hub",
        "description": "48-hour team hackathon building tools that improve campus life.",
        "capacity": 80,
        "starts_at": "2027-02-05T09:00:00Z",
    },
    {
        "title": "Career Fair 2027",
        "category": "Career",
        "location": "Main Hall",
        "description": "Meet recruiters from leading tech companies and startups.",
        "capacity": 300,
        "starts_at": "2027-02-18T11:00:00Z",
    },
]


def parse(raw):
    """Parse a JSON body, falling back to a readable text snippet."""
    if not raw:
        return {}
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return {"raw": raw.strip()[:500]}


def request(method, path, body=None, token=None):
    url = f"{API_BASE}{path}"
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            raw = resp.read().decode()
            return resp.status, parse(raw)
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode()
        payload = parse(raw)
        if exc.code == 502:
            payload = {
                "error": "502 Bad Gateway from nginx "
                "(an upstream service may still be starting or nginx cached a stale IP). "
                "Run: docker compose restart nginx"
            }
        return exc.code, payload
    except urllib.error.URLError as exc:
        print(f"Cannot reach {url}: {exc}. Is the stack running?")
        sys.exit(1)


def ensure_user(name, email, role, department):
    status, data = request(
        "POST",
        "/api/auth/register",
        {
            "name": name,
            "email": email,
            "password": PASSWORD,
            "role": role,
            "department": department,
        },
    )
    if status in (200, 201):
        return data["token"], data["user"]
    if status == 409:
        status, data = request(
            "POST", "/api/auth/login", {"email": email, "password": PASSWORD}
        )
        if status == 200:
            return data["token"], data["user"]
    print(f"Could not create/login {email}: {status} {data}")
    sys.exit(1)


def main():
    lecturer_token, _ = ensure_user(
        "Dr. Ada Lovelace", "lecturer@campus.edu", "lecturer", "School of Computing"
    )
    student_token, _ = ensure_user(
        "Sam Student", "student@campus.edu", "student", "MSc Computer Science"
    )

    # Keep the demo profiles tidy even if the accounts already existed.
    request(
        "PATCH",
        "/api/auth/me",
        {"name": "Dr. Ada Lovelace", "department": "School of Computing"},
        lecturer_token,
    )
    request(
        "PATCH",
        "/api/auth/me",
        {"name": "Sam Student", "department": "MSc Computer Science"},
        student_token,
    )

    status, courses = request("GET", "/api/courses")
    if status != 200:
        print(f"Could not list courses: {status} {courses}")
        sys.exit(1)

    # Create only the demo courses that are missing (idempotent re-runs).
    existing_codes = {c.get("code") for c in courses if c.get("code")}
    existing_titles = {c.get("title") for c in courses if c.get("title")}
    for course in DEMO_COURSES:
        if course["code"] in existing_codes or course["title"] in existing_titles:
            continue
        status, data = request("POST", "/api/courses", course, lecturer_token)
        print(f"create course {course['code']}: {status}")

    status, events = request("GET", "/api/events")
    existing_event_titles = {e.get("title") for e in events} if status == 200 else set()
    for event in DEMO_EVENTS:
        if event["title"] in existing_event_titles:
            continue
        status, data = request("POST", "/api/events", event, lecturer_token)
        print(f"create event {event['title']}: {status}")

    # Enroll the student in the first two courses (skip already enrolled).
    status, enrolled = request("GET", "/api/enrollments/mine", None, student_token)
    enrolled_ids = {c.get("id") for c in enrolled} if status == 200 else set()
    status, courses = request("GET", "/api/courses")
    for course in (courses[:2] if status == 200 else []):
        if course["id"] in enrolled_ids:
            print(f"enroll student in {course['title']}: already enrolled")
            continue
        status, data = request(
            "POST", f"/api/courses/{course['id']}/enroll", None, student_token
        )
        print(f"enroll student in {course['title']}: {status}")

    # RSVP the student to the first two events (skip already registered).
    status, mine = request("GET", "/api/rsvps/mine", None, student_token)
    rsvp_ids = {e.get("id") for e in mine} if status == 200 else set()
    status, events = request("GET", "/api/events")
    for event in (events[:2] if status == 200 else []):
        if event["id"] in rsvp_ids:
            print(f"RSVP student to {event['title']}: already registered")
            continue
        status, data = request(
            "POST", f"/api/events/{event['id']}/rsvp", None, student_token
        )
        print(f"RSVP student to {event['title']}: {status}")

    print("\nDemo accounts ready (open http://localhost:8080):")
    print(f"  Lecturer: lecturer@campus.edu / {PASSWORD}")
    print(f"  Student : student@campus.edu  / {PASSWORD}")


if __name__ == "__main__":
    main()
