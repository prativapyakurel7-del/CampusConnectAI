'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Course, EventItem } from '@/lib/types';
import { Avatar, Badge, PageHead, StatCard } from '@/components/ui';
import { BookIcon, CalendarIcon, LogoutIcon, MailIcon, UsersIcon } from '@/components/icons';

export default function ProfilePage() {
  const { user, refresh, logout } = useAuth();
  const router = useRouter();

  const [name, setName] = useState('');
  const [department, setDepartment] = useState('');
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [stats, setStats] = useState({ enrolled: 0, events: 0 });

  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setDepartment(user.department || '');
      setBio(user.bio || '');
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    Promise.all([api<Course[]>('/enrollments/mine'), api<EventItem[]>('/rsvps/mine')])
      .then(([en, rs]) => setStats({ enrolled: en.length, events: rs.length }))
      .catch(() => {});
  }, [user]);

  async function save() {
    setSaving(true);
    setStatus(null);
    try {
      await api('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ name, department, bio }),
      });
      await refresh();
      setStatus({ type: 'success', text: 'Profile updated.' });
    } catch (err: any) {
      setStatus({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  function doLogout() {
    logout();
    router.replace('/login');
  }

  if (!user) return null;

  const since = user.created_at
    ? new Date(user.created_at).toLocaleDateString(undefined, {
        month: 'long',
        year: 'numeric',
      })
    : '—';

  return (
    <div>
      <PageHead title="Your profile" subtitle="Manage your account details and preferences." />

      {status && <div className={`alert ${status.type} mb-16`}>{status.text}</div>}

      <div className="grid-4 mb-16">
        <StatCard tone="indigo" label="Enrolled courses" value={stats.enrolled} icon={<BookIcon />} />
        <StatCard tone="green" label="Events joined" value={stats.events} icon={<CalendarIcon />} />
        <StatCard
          tone="amber"
          label="Role"
          value={<span style={{ fontSize: 18, textTransform: 'capitalize' }}>{user.role}</span>}
          icon={<UsersIcon />}
        />
        <StatCard
          tone="red"
          label="Member since"
          value={<span style={{ fontSize: 18 }}>{since}</span>}
          icon={<CalendarIcon />}
        />
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card">
          <div className="row" style={{ gap: 16 }}>
            <Avatar name={user.name} size={72} />
            <div>
              <h2 style={{ fontSize: 20 }}>{user.name}</h2>
              <div className="row mt-4" style={{ gap: 8 }}>
                <Badge tone="primary">{user.role}</Badge>
                {user.department && <span className="muted small">{user.department}</span>}
              </div>
            </div>
          </div>

          <div className="list mt-16">
            <div className="list-row">
              <div className="notif-icon"><MailIcon width={18} height={18} /></div>
              <div className="grow">
                <div className="desc">Email</div>
                <div className="title">{user.email}</div>
              </div>
            </div>
            <div className="list-row">
              <div className="notif-icon"><UsersIcon width={18} height={18} /></div>
              <div className="grow">
                <div className="desc">Department</div>
                <div className="title">{user.department || 'Not set'}</div>
              </div>
            </div>
          </div>

          {user.bio && <p className="muted small mt-16">{user.bio}</p>}

          <button className="btn danger mt-16" onClick={doLogout}>
            <LogoutIcon width={16} height={16} /> Log out
          </button>
        </div>

        <div className="card">
          <h2 className="section-title">Edit details</h2>
          <div className="stack" style={{ gap: 14 }}>
            <label className="field">
              Full name
              <input value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="field">
              Department / programme
              <input
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="e.g. MSc Computer Science"
              />
            </label>
            <label className="field">
              Bio
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Tell us a little about yourself"
              />
            </label>
            <div className="row">
              <button className="btn" onClick={save} disabled={saving || !name.trim()}>
                {saving ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
