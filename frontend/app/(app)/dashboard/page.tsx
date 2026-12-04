'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Course, EventItem, Notification } from '@/lib/types';
import { Badge, EmptyState, Spinner, StatCard } from '@/components/ui';
import {
  ArrowRightIcon,
  BellIcon,
  BookIcon,
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  MapPinIcon,
  SparklesIcon,
  UsersIcon,
} from '@/components/icons';

function formatDate(value?: string) {
  if (!value) return 'TBD';
  return new Date(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [courses, setCourses] = useState<Course[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [enrolled, setEnrolled] = useState<Course[]>([]);
  const [rsvps, setRsvps] = useState<EventItem[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [c, e, en, rs, n] = await Promise.all([
        api<Course[]>('/courses'),
        api<EventItem[]>('/events'),
        api<Course[]>('/enrollments/mine'),
        api<EventItem[]>('/rsvps/mine'),
        api<Notification[]>('/notifications'),
      ]);
      setCourses(c);
      setEvents(e);
      setEnrolled(en);
      setRsvps(rs);
      setNotifications(n);
    } catch {
      /* handled by shell */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const unread = notifications.filter((n) => !n.read).length;
  const upcoming = (rsvps.length ? rsvps : events).slice(0, 3);
  const firstName = user?.name?.split(' ')[0] || 'there';

  if (loading) {
    return (
      <div className="center-screen">
        <Spinner lg />
        <span>Loading your dashboard…</span>
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 22 }}>
      <div className="hero">
        <h1>Hello, {firstName}</h1>
        <p>
          Browse your courses, keep up with campus events, and let the AI assistant point
          you to what matters next.
        </p>
        <div className="hero-actions">
          <Link className="btn secondary" href="/courses">
            <BookIcon width={16} height={16} /> Browse courses
          </Link>
          <Link className="btn secondary" href="/assistant">
            <SparklesIcon width={16} height={16} /> Ask the AI assistant
          </Link>
        </div>
      </div>

      <div className="grid-4">
        <StatCard
          tone="indigo"
          label="Enrolled courses"
          value={enrolled.length}
          icon={<BookIcon />}
        />
        <StatCard tone="green" label="Events joined" value={rsvps.length} icon={<CalendarIcon />} />
        <StatCard tone="amber" label="Available courses" value={courses.length} icon={<UsersIcon />} />
        <StatCard tone="red" label="Unread alerts" value={unread} icon={<BellIcon />} />
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="between mb-16">
            <h2 className="section-title" style={{ marginBottom: 0 }}>Your courses</h2>
            <Link className="btn ghost sm" href="/courses">
              View all <ArrowRightIcon width={15} height={15} />
            </Link>
          </div>
          {enrolled.length === 0 ? (
            <EmptyState
              icon={<BookIcon />}
              title="No enrollments yet"
              description="Browse the course catalog and enroll to start learning."
              action={
                <Link className="btn sm" href="/courses">
                  Find a course
                </Link>
              }
            />
          ) : (
            <div className="list">
              {enrolled.slice(0, 4).map((course) => (
                <div className="list-row" key={course.id}>
                  <div className="notif-icon">
                    <BookIcon width={18} height={18} />
                  </div>
                  <div className="grow">
                    <div className="title">{course.title}</div>
                    <div className="desc">
                      {course.code} · {course.credits || 3} credits
                    </div>
                  </div>
                  <Badge tone="green">Enrolled</Badge>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="between mb-16">
            <h2 className="section-title" style={{ marginBottom: 0 }}>Upcoming events</h2>
            <Link className="btn ghost sm" href="/events">
              View all <ArrowRightIcon width={15} height={15} />
            </Link>
          </div>
          {upcoming.length === 0 ? (
            <EmptyState
              icon={<CalendarIcon />}
              title="No events scheduled"
              description="Check back soon for workshops, seminars and career fairs."
              action={
                <Link className="btn sm" href="/events">
                  Explore events
                </Link>
              }
            />
          ) : (
            <div className="list">
              {upcoming.map((event) => (
                <div className="list-row" key={event.id}>
                  <div className="date-tile">
                    <div className="m">
                      {event.starts_at
                        ? new Date(event.starts_at).toLocaleDateString(undefined, { month: 'short' })
                        : 'TBD'}
                    </div>
                    <div className="d">
                      {event.starts_at ? new Date(event.starts_at).getDate() : '—'}
                    </div>
                  </div>
                  <div className="grow">
                    <div className="title">{event.title}</div>
                    <div className="desc">
                      <MapPinIcon width={13} height={13} style={{ verticalAlign: '-2px' }} />{' '}
                      {event.location || 'Location TBD'} · {formatDate(event.starts_at)}
                    </div>
                  </div>
                  {rsvps.some((r) => r.id === event.id) && <Badge tone="primary">Going</Badge>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="between mb-16">
            <h2 className="section-title" style={{ marginBottom: 0 }}>Recent notifications</h2>
            <Link className="btn ghost sm" href="/notifications">
              View all <ArrowRightIcon width={15} height={15} />
            </Link>
          </div>
          {notifications.length === 0 ? (
            <EmptyState icon={<BellIcon />} title="You're all caught up" />
          ) : (
            <div className="list">
              {notifications.slice(0, 4).map((n) => (
                <div className="list-row" key={n.id}>
                  <div className="notif-icon">
                    <BellIcon width={18} height={18} />
                  </div>
                  <div className="grow">
                    <div className="title">{n.title}</div>
                    <div className="desc">{n.message}</div>
                  </div>
                  {!n.read && <Badge tone="primary">New</Badge>}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card" style={{ background: 'linear-gradient(135deg,#eef2ff,#f5f3ff)' }}>
          <div className="row" style={{ gap: 12 }}>
            <div className="stat-icon indigo">
              <SparklesIcon />
            </div>
            <div>
              <h2 className="section-title" style={{ marginBottom: 2 }}>AI study assistant</h2>
              <p className="muted small">Get personalised course and event suggestions.</p>
            </div>
          </div>
          <div className="row mt-16" style={{ gap: 8 }}>
            <Badge tone="violet"><CheckIcon width={13} height={13} /> Personalised</Badge>
            <Badge tone="violet"><ClockIcon width={13} height={13} /> Always available</Badge>
          </div>
          <Link className="btn mt-16" href="/assistant">
            <SparklesIcon width={16} height={16} /> Open assistant
          </Link>
        </div>
      </div>
    </div>
  );
}
