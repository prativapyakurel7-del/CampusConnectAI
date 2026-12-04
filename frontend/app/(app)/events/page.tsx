'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { EventItem } from '@/lib/types';
import { Badge, EmptyState, PageHead, Spinner } from '@/components/ui';
import Modal from '@/components/Modal';
import {
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  MapPinIcon,
  PlusIcon,
  SearchIcon,
  UsersIcon,
} from '@/components/icons';

const EMPTY_FORM = {
  title: '',
  category: 'General',
  location: '',
  capacity: '100',
  starts_at: '',
  description: '',
};

export default function EventsPage() {
  const { user } = useAuth();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [rsvps, setRsvps] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [status, setStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [creating, setCreating] = useState(false);

  const canManage = user?.role === 'lecturer' || user?.role === 'admin';
  const rsvpIds = useMemo(() => new Set(rsvps.map((e) => e.id)), [rsvps]);

  const load = useCallback(async () => {
    try {
      const [e, rs] = await Promise.all([api<EventItem[]>('/events'), api<EventItem[]>('/rsvps/mine')]);
      setEvents(e);
      setRsvps(rs);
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
    () => ['All', ...Array.from(new Set(events.map((e) => e.category || 'General')))],
    [events]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((e) => {
      const matchCat = category === 'All' || (e.category || 'General') === category;
      const haystack = [e.title, e.description, e.location, e.category]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return matchCat && (!q || haystack.includes(q));
    });
  }, [events, search, category]);

  async function rsvp(event: EventItem) {
    setBusyId(event.id);
    setStatus(null);
    try {
      await api(`/events/${event.id}/rsvp`, { method: 'POST' });
      setStatus({ type: 'success', text: `You're registered for ${event.title}.` });
      await load();
    } catch (err: any) {
      setStatus({ type: 'error', text: err.message });
    } finally {
      setBusyId(null);
    }
  }

  async function createEvent() {
    setCreating(true);
    setStatus(null);
    try {
      await api('/events', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          capacity: Number(form.capacity) || 100,
          starts_at: form.starts_at ? new Date(form.starts_at).toISOString() : null,
        }),
      });
      setShowModal(false);
      setForm({ ...EMPTY_FORM });
      setStatus({ type: 'success', text: 'Event created successfully.' });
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
        title="Campus events"
        subtitle="Workshops, seminars, hackathons and career fairs."
        actions={
          canManage && (
            <button className="btn" onClick={() => setShowModal(true)}>
              <PlusIcon width={16} height={16} /> New event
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
            placeholder="Search events by title or location…"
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
            icon={<CalendarIcon />}
            title="No events found"
            description="Try a different search, or create a new event if you are a lecturer."
            action={
              canManage ? (
                <button className="btn sm" onClick={() => setShowModal(true)}>
                  <PlusIcon width={15} height={15} /> Add event
                </button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="grid">
          {filtered.map((event) => {
            const isGoing = rsvpIds.has(event.id);
            const date = event.starts_at ? new Date(event.starts_at) : null;
            const pct = event.capacity
              ? Math.min(100, Math.round(((event.rsvp_count || 0) / event.capacity) * 100))
              : 0;
            return (
              <div className="card hover" key={event.id}>
                <div className="event-card">
                  <div className="date-tile">
                    <div className="m">
                      {date ? date.toLocaleDateString(undefined, { month: 'short' }) : 'TBD'}
                    </div>
                    <div className="d">{date ? date.getDate() : '—'}</div>
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="between" style={{ alignItems: 'flex-start' }}>
                      <div className="course-title">{event.title}</div>
                      <Badge tone="violet">{event.category || 'General'}</Badge>
                    </div>
                    <p className="course-desc mt-8">
                      {event.description || 'No description provided.'}
                    </p>
                    <div className="meta-list">
                      <span><MapPinIcon width={14} height={14} /> {event.location || 'TBD'}</span>
                      {date && (
                        <span>
                          <ClockIcon width={14} height={14} />{' '}
                          {date.toLocaleTimeString(undefined, {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                      <span><UsersIcon width={14} height={14} /> {event.rsvp_count || 0} going</span>
                    </div>
                    <div className="cap-bar mt-12">
                      <div className="cap-fill" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="card-actions">
                      <button
                        className={`btn sm ${isGoing ? 'secondary' : ''}`}
                        disabled={isGoing || busyId === event.id}
                        onClick={() => rsvp(event)}
                      >
                        {isGoing ? (
                          <>
                            <CheckIcon width={15} height={15} /> Registered
                          </>
                        ) : busyId === event.id ? (
                          'Registering…'
                        ) : (
                          'RSVP'
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title="Create a new event"
        footer={
          <>
            <button className="btn secondary" onClick={() => setShowModal(false)}>
              Cancel
            </button>
            <button className="btn" onClick={createEvent} disabled={creating || !form.title}>
              {creating ? 'Creating…' : 'Create event'}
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
              placeholder="e.g. Cloud Native Workshop"
            />
          </label>
          <label className="field">
            Category
            <input
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              placeholder="Workshop"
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
          <label className="field">
            Location
            <input
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              placeholder="Auditorium A"
            />
          </label>
          <label className="field">
            Date & time
            <input
              type="datetime-local"
              value={form.starts_at}
              onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
            />
          </label>
          <label className="field span-2">
            Description
            <textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="What is this event about?"
            />
          </label>
        </div>
      </Modal>
    </div>
  );
}
