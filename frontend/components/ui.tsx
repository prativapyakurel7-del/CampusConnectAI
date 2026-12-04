import type { ReactNode } from 'react';

const GRADIENTS = [
  'linear-gradient(135deg,#6366f1,#8b5cf6)',
  'linear-gradient(135deg,#0ea5e9,#2563eb)',
  'linear-gradient(135deg,#10b981,#059669)',
  'linear-gradient(135deg,#f59e0b,#ef4444)',
  'linear-gradient(135deg,#ec4899,#8b5cf6)',
];

function initials(name: string): string {
  const parts = (name || '?').trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const index = [...(name || '')].reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % GRADIENTS.length;
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, fontSize: size * 0.4, background: GRADIENTS[index] }}
      title={name}
    >
      {initials(name)}
    </span>
  );
}

export function Badge({
  children,
  tone = 'gray',
}: {
  children: ReactNode;
  tone?: 'gray' | 'primary' | 'green' | 'amber' | 'red' | 'violet';
}) {
  return <span className={`badge ${tone === 'gray' ? '' : tone}`}>{children}</span>;
}

export function Spinner({ lg = false }: { lg?: boolean }) {
  return <span className={`spinner ${lg ? 'lg' : ''}`} />;
}

export function StatCard({
  icon,
  label,
  value,
  tone = 'indigo',
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  tone?: 'indigo' | 'green' | 'amber' | 'red';
}) {
  return (
    <div className="card">
      <div className="stat">
        <div className={`stat-icon ${tone}`}>{icon}</div>
        <div>
          <div className="stat-value">{value}</div>
          <div className="stat-label">{label}</div>
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <strong>{title}</strong>
      {description && <p className="muted small" style={{ maxWidth: 380 }}>{description}</p>}
      {action && <div className="mt-12">{action}</div>}
    </div>
  );
}

export function PageHead({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="sub">{subtitle}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </div>
  );
}
