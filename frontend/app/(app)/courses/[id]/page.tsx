'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import type { Course } from '@/lib/types';
import { Badge, EmptyState, Spinner } from '@/components/ui';
import {
  ArrowRightIcon,
  BookIcon,
  ClockIcon,
  UsersIcon,
} from '@/components/icons';

export default function CourseDetailPage() {
  const params = useParams();
  const id = String(params?.id || '');

  const [course, setCourse] = useState<Course | null>(null);
  const [enrolled, setEnrolled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const [c, mine] = await Promise.all([
        api<Course>(`/courses/${id}`),
        api<Course[]>('/enrollments/mine'),
      ]);
      setCourse(c);
      setEnrolled(mine.some((m) => m.id === id));
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (id) load();
  }, [id, load]);

  async function enroll() {
    setBusy(true);
    setStatus(null);
    try {
      await api(`/courses/${id}/enroll`, { method: 'POST' });
      setStatus({ type: 'success', text: 'You are enrolled. Check your notifications!' });
      await load();
    } catch (err: any) {
      setStatus({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="center-screen">
        <Spinner lg />
      </div>
    );
  }

  if (notFound || !course) {
    return (
      <div className="card">
        <EmptyState
          icon={<BookIcon />}
          title="Course not found"
          description="This course may have been removed."
          action={
            <Link className="btn sm" href="/courses">
              Back to catalog
            </Link>
          }
        />
      </div>
    );
  }

  const pct = course.capacity
    ? Math.min(100, Math.round(((course.enrolled_count || 0) / course.capacity) * 100))
    : 0;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <Link className="btn ghost sm" href="/courses" style={{ alignSelf: 'flex-start' }}>
        <ArrowRightIcon width={15} height={15} style={{ transform: 'rotate(180deg)' }} />
        Back to courses
      </Link>

      {status && <div className={`alert ${status.type}`}>{status.text}</div>}

      <div className="hero">
        <div className="row" style={{ gap: 10, marginBottom: 8 }}>
          <Badge tone="violet">{course.category || 'General'}</Badge>
          {course.code && <span className="badge">{course.code}</span>}
        </div>
        <h1>{course.title}</h1>
        <p>{course.description || 'No description provided.'}</p>
        <div className="hero-actions">
          <button className="btn secondary" onClick={enroll} disabled={enrolled || busy}>
            {enrolled ? 'Enrolled' : busy ? 'Enrolling…' : 'Enroll in this course'}
          </button>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h2 className="section-title">Course details</h2>
          <div className="list">
            <div className="list-row">
              <div className="notif-icon"><BookIcon width={18} height={18} /></div>
              <div className="grow">
                <div className="desc">Credits</div>
                <div className="title">{course.credits || 3} credits</div>
              </div>
            </div>
            <div className="list-row">
              <div className="notif-icon"><ClockIcon width={18} height={18} /></div>
              <div className="grow">
                <div className="desc">Schedule</div>
                <div className="title">{course.schedule || 'To be announced'}</div>
              </div>
            </div>
            <div className="list-row">
              <div className="notif-icon"><UsersIcon width={18} height={18} /></div>
              <div className="grow">
                <div className="desc">Lecturer</div>
                <div className="title">{course.lecturer_name || 'Staff'}</div>
              </div>
            </div>
          </div>
        </div>

        <div className="card">
          <h2 className="section-title">Enrollment</h2>
          <div className="stat-value">{course.enrolled_count || 0}</div>
          <div className="stat-label">students enrolled</div>
          <div className="capacity mt-16">
            <div className="cap-labels">
              <span>{course.enrolled_count || 0} enrolled</span>
              <span>{course.capacity || 30} seats</span>
            </div>
            <div className="cap-bar">
              <div className="cap-fill" style={{ width: `${pct}%` }} />
            </div>
          </div>
          <p className="muted small mt-16">
            {Math.max(0, (course.capacity || 30) - (course.enrolled_count || 0))} seats
            remaining. Enroll now to secure your place.
          </p>
        </div>
      </div>
    </div>
  );
}
