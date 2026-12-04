'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { Avatar, Spinner } from '@/components/ui';
import {
  BellIcon,
  BookIcon,
  CalendarIcon,
  DashboardIcon,
  LogoutIcon,
  MenuIcon,
  SparklesIcon,
  UserIcon,
} from '@/components/icons';

const NAV = [
  { href: '/dashboard', label: 'Dashboard', icon: DashboardIcon },
  { href: '/courses', label: 'Courses', icon: BookIcon },
  { href: '/events', label: 'Events', icon: CalendarIcon },
  { href: '/notifications', label: 'Notifications', icon: BellIcon },
  { href: '/assistant', label: 'AI Assistant', icon: SparklesIcon },
  { href: '/profile', label: 'Profile', icon: UserIcon },
];

function isActive(href: string, pathname: string): boolean {
  if (href === '/dashboard') return pathname === '/dashboard';
  return pathname === href || pathname.startsWith(href + '/');
}

export default function AppShell({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);

  const loadUnread = useCallback(async () => {
    try {
      const data = await api<{ count: number }>('/notifications/unread-count');
      setUnread(data.count);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    loadUnread();
    const timer = setInterval(loadUnread, 30000);
    return () => clearInterval(timer);
  }, [user, pathname, loadUnread]);

  if (loading || !user) {
    return (
      <div className="center-screen">
        <Spinner lg />
        <span>Loading your workspace…</span>
      </div>
    );
  }

  const base = NAV.find((item) => isActive(item.href, pathname));
  let title = base?.label ?? 'Dashboard';
  if (pathname.startsWith('/courses/') && pathname !== '/courses') title = 'Course details';

  return (
    <div className="app">
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">C</div>
          <div>
            <div className="brand-name">CampusConnect</div>
            <div className="brand-sub">AI Platform</div>
          </div>
        </div>

        <div className="side-label">Menu</div>
        {NAV.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href, pathname);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`nav-item ${active ? 'active' : ''}`}
              onClick={() => setOpen(false)}
            >
              <Icon width={18} height={18} />
              <span>{item.label}</span>
              {item.href === '/notifications' && unread > 0 && (
                <span className="nav-badge">{unread}</span>
              )}
            </Link>
          );
        })}

        <div className="sidebar-footer">
          <Avatar name={user.name} size={38} />
          <div className="who">
            <strong>{user.name}</strong>
            <span>{user.role}</span>
          </div>
          <button
            className="icon-btn"
            onClick={logout}
            title="Logout"
            style={{ marginLeft: 'auto', background: 'transparent', borderColor: 'transparent', color: '#94a3b8' }}
          >
            <LogoutIcon width={18} height={18} />
          </button>
        </div>
      </aside>

      {open && <div className="overlay" onClick={() => setOpen(false)} />}

      <div className="main">
        <header className="topbar">
          <div className="row" style={{ gap: 12 }}>
            <button
              className="icon-btn menu-btn"
              onClick={() => setOpen((v) => !v)}
              aria-label="Toggle menu"
            >
              <MenuIcon />
            </button>
            <div>
              <div className="topbar-title">{title}</div>
              <div className="topbar-sub">Welcome back, {user.name.split(' ')[0]}</div>
            </div>
          </div>
          <div className="topbar-actions">
            <Link href="/assistant" className="btn secondary sm">
              <SparklesIcon width={16} height={16} />
              Ask AI
            </Link>
            <Link href="/notifications" className="icon-btn" aria-label="Notifications">
              <BellIcon />
              {unread > 0 && <span className="pip" />}
            </Link>
            <Link href="/profile" aria-label="Profile">
              <Avatar name={user.name} size={40} />
            </Link>
          </div>
        </header>
        <div className="content">{children}</div>
      </div>
    </div>
  );
}
