'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Notification } from '@/lib/types';
import { Badge, EmptyState, PageHead, Spinner } from '@/components/ui';
import { BellIcon, BookIcon, CalendarIcon, CheckIcon } from '@/components/icons';

function iconFor(type: string) {
  if (type === 'enrollment') return <BookIcon width={18} height={18} />;
  if (type === 'rsvp') return <CalendarIcon width={18} height={18} />;
  return <BellIcon width={18} height={18} />;
}

export default function NotificationsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api<Notification[]>('/notifications');
      setItems(data);
    } catch {
      /* handled by shell */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const unread = items.filter((n) => !n.read).length;
  const visible = useMemo(
    () => (filter === 'unread' ? items.filter((n) => !n.read) : items),
    [items, filter]
  );

  async function markRead(id: string) {
    await api(`/notifications/${id}/read`, { method: 'PATCH' });
    await load();
  }

  async function markAll() {
    setBusy(true);
    try {
      await api('/notifications/read-all', { method: 'PATCH' });
      await load();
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

  return (
    <div>
      <PageHead
        title="Notifications"
        subtitle="Stay updated on your enrollments, RSVPs and campus activity."
        actions={
          unread > 0 && (
            <button className="btn secondary" onClick={markAll} disabled={busy}>
              <CheckIcon width={16} height={16} /> Mark all as read
            </button>
          )
        }
      />

      <div className="filters">
        <button
          className={`chip ${filter === 'all' ? 'active' : ''}`}
          onClick={() => setFilter('all')}
        >
          All ({items.length})
        </button>
        <button
          className={`chip ${filter === 'unread' ? 'active' : ''}`}
          onClick={() => setFilter('unread')}
        >
          Unread ({unread})
        </button>
      </div>

      {visible.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<BellIcon />}
            title={filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
            description="Enroll in a course or RSVP to an event and updates will appear here."
            action={
              <div className="row" style={{ justifyContent: 'center' }}>
                <Link className="btn sm secondary" href="/courses">
                  Browse courses
                </Link>
                <Link className="btn sm" href="/events">
                  Explore events
                </Link>
              </div>
            }
          />
        </div>
      ) : (
        <div className="stack" style={{ gap: 12 }}>
          {visible.map((n) => (
            <div
              key={n.id}
              className={`card notif ${n.read ? '' : 'unread'}`}
              style={{ opacity: n.read ? 0.75 : 1 }}
            >
              <div className="notif-icon">{iconFor(n.type)}</div>
              <div className="grow" style={{ flex: 1, minWidth: 0 }}>
                <div className="between" style={{ alignItems: 'flex-start' }}>
                  <strong>{n.title}</strong>
                  <Badge tone={n.read ? 'gray' : 'primary'}>{n.type}</Badge>
                </div>
                <p className="muted small mt-4">{n.message}</p>
                <div className="between mt-8">
                  <span className="tiny muted">
                    {new Date(n.created_at).toLocaleString()}
                  </span>
                  {!n.read && (
                    <button className="btn ghost sm" onClick={() => markRead(n.id)}>
                      Mark as read
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
