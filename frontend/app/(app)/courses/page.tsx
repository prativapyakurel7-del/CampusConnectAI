'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Course } from '@/lib/types';
import { Badge, EmptyState, PageHead, Spinner } from '@/components/ui';
import Modal from '@/components/Modal';
import {
  BookIcon,
  CheckIcon,
  ClockIcon,
  PlusIcon,
  SearchIcon,
  UsersIcon,
} from '@/components/icons';

const EMPTY_FORM = {
  title: '',
  code: '',
  category: 'General',
  credits: '3',
  capacity: '30',
  schedule: '',
  description: '',
};

export default function CoursesPage() {
  const { user } = useAuth();
  const [courses, setCourses] = useState<Course[]>([]);
  const [enrolled, setEnrolled] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [status, setStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [creating, setCreating] = useState(false);

  const canManage = user?.role === 'lecturer' || user?.role === 'admin';
  const enrolledIds = useMemo(() => new Set(enrolled.map((c) => c.id)), [enrolled]);

  const load = useCallback(async () => {
    try {
      const [c, en] = await Promise.all([api<Course[]>('/courses'), api<Course[]>('/enrollments/mine')]);
      setCourses(c);
      setEnrolled(en);
    } catch (err: any) {
      setStatus({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(courses.map((c) => c.category || 'General')))],
    [courses]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((c) => {
      const matchCat = category === 'All' || (c.category || 'General') === category;
      const haystack = [c.title, c.code, c.description, c.category, c.lecturer_name]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return matchCat && (!q || haystack.includes(q));
    });
  }, [courses, search, category]);

  async function enroll(course: Course) {
    setBusyId(course.id);
    setStatus(null);
    try {
      await api(`/courses/${course.id}/enroll`, { method: 'POST' });
      setStatus({ type: 'success', text: `Enrolled in ${course.title}.` });
      await load();
    } catch (err: any) {
      setStatus({ type: 'error', text: err.message });
    } finally {
      setBusyId(null);
    }
  }

  async function createCourse() {
    setCreating(true);
    setStatus(null);
    try {
      await api('/courses', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          credits: Number(form.credits) || 3,
          capacity: Number(form.capacity) || 30,
        }),
      });
      setShowModal(false);
      setForm({ ...EMPTY_FORM });
      setStatus({ type: 'success', text: 'Course created successfully.' });
      await load();
    } catch (err: any) {
      setStatus({ type: 'error', text: err.message });
    } finally {
      setCreating(false);
    }
  }

  if (loading) {
    return (
      <div className="center-screen">
        <Spinner lg />
      </div>
    );
  }

  return (
    <div>
      <PageHead
        title="Course catalog"
        subtitle="Discover modules, check schedules and enroll in a click."
        actions={
          canManage && (
            <button className="btn" onClick={() => setShowModal(true)}>
              <PlusIcon width={16} height={16} /> New course
            </button>
          )
        }
      />

      {status && <div className={`alert ${status.type} mb-16`}>{status.text}</div>}

      <div className="filters">
        <div className="search">
          <span className="search-icon">
            <SearchIcon width={17} height={17} />
          </span>
          <input
            placeholder="Search by title, code or lecturer…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {categories.map((cat) => (
          <button
            key={cat}
            className={`chip ${category === cat ? 'active' : ''}`}
            onClick={() => setCategory(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<BookIcon />}
            title="No courses found"
            description="Try a different search or category, or create a new course."
            action={
              canManage ? (
                <button className="btn sm" onClick={() => setShowModal(true)}>
                  <PlusIcon width={15} height={15} /> Add course
                </button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="grid">
          {filtered.map((course) => {
            const isEnrolled = enrolledIds.has(course.id);
            const pct = course.capacity
              ? Math.min(100, Math.round(((course.enrolled_count || 0) / course.capacity) * 100))
              : 0;
            return (
              <div className="card hover course-card" key={course.id}>
                <div className="course-top">
                  <div>
                    <Link className="course-title" href={`/courses/${course.id}`}>
                      {course.title}
                    </Link>
                    {course.code && <div className="muted tiny mt-4">{course.code}</div>}
                  </div>
                  <Badge tone="violet">{course.category || 'General'}</Badge>
                </div>

                <p className="course-desc">{course.description || 'No description provided.'}</p>

                <div className="meta-list">
                  <span><BookIcon width={14} height={14} /> {course.credits || 3} credits</span>
                  {course.schedule && (
                    <span><ClockIcon width={14} height={14} /> {course.schedule}</span>
                  )}
                  {course.lecturer_name && (
                    <span><UsersIcon width={14} height={14} /> {course.lecturer_name}</span>
                  )}
                </div>

                <div className="capacity">
                  <div className="cap-labels">
                    <span>{course.enrolled_count || 0} enrolled</span>
                    <span>{pct}% of {course.capacity || 30} seats</span>
                  </div>
                  <div className="cap-bar">
                    <div className="cap-fill" style={{ width: `${pct}%` }} />
                  </div>
                </div>

                <div className="card-actions">
                  <Link className="btn secondary sm" href={`/courses/${course.id}`}>
                    View details
                  </Link>
                  <button
                    className={`btn sm ${isEnrolled ? 'secondary' : ''}`}
                    disabled={isEnrolled || busyId === course.id}
                    onClick={() => enroll(course)}
                  >
                    {isEnrolled ? (
                      <>
                        <CheckIcon width={15} height={15} /> Enrolled
                      </>
                    ) : busyId === course.id ? (
                      'Enrolling…'
                    ) : (
                      'Enroll'
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title="Create a new course"
        footer={
          <>
            <button className="btn secondary" onClick={() => setShowModal(false)}>
              Cancel
            </button>
            <button className="btn" onClick={createCourse} disabled={creating || !form.title}>
              {creating ? 'Creating…' : 'Create course'}
            </button>
          </>
        }
      >
        <div className="form-grid">
          <label className="field span-2">
            Title
            <input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Distributed Systems"
            />
          </label>
          <label className="field">
            Code
            <input
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              placeholder="CS601"
            />
          </label>
          <label className="field">
            Category
            <input
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              placeholder="Cloud"
            />
          </label>
          <label className="field">
            Credits
            <input
              type="number"
              value={form.credits}
              onChange={(e) => setForm({ ...form, credits: e.target.value })}
            />
          </label>
          <label className="field">
            Capacity
            <input
              type="number"
              value={form.capacity}
              onChange={(e) => setForm({ ...form, capacity: e.target.value })}
            />
          </label>
          <label className="field span-2">
            Schedule
            <input
              value={form.schedule}
              onChange={(e) => setForm({ ...form, schedule: e.target.value })}
              placeholder="Mon & Wed · 10:00–12:00"
            />
          </label>
          <label className="field span-2">
            Description
            <textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="What will students learn?"
            />
          </label>
        </div>
      </Modal>
    </div>
  );
}
