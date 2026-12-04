'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { api, setToken } from '@/lib/api';
import { CheckIcon, SparklesIcon } from '@/components/icons';

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('student');
  const [department, setDepartment] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const data = await api<{ token: string }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, password, role, department }),
      });
      setToken(data.token);
      router.push('/dashboard');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth">
      <aside className="auth-aside">
        <div className="brand" style={{ padding: 0, color: '#fff' }}>
          <div className="brand-mark">C</div>
          <div>
            <div className="brand-name">CampusConnect</div>
            <div className="brand-sub">AI Platform</div>
          </div>
        </div>
        <div>
          <h1 style={{ fontSize: 34, lineHeight: 1.15, color: '#fff' }}>
            Everything your campus needs, in one place.
          </h1>
          <div className="points">
            {[
              'One account for courses, events and alerts',
              'A personalised AI study assistant',
              'Built on a scalable microservices architecture',
            ].map((point) => (
              <div className="point" key={point}>
                <span className="dot"><CheckIcon width={14} height={14} /></span>
                <span>{point}</span>
              </div>
            ))}
          </div>
        </div>
        <p className="small" style={{ color: '#7c8aa5' }}>
          Cloud-native microservices project
        </p>
      </aside>

      <main className="auth-main">
        <div className="auth-card">
          <div className="row mb-16" style={{ gap: 8 }}>
            <span className="badge primary"><SparklesIcon width={13} height={13} /> CampusConnect AI</span>
          </div>
          <h1>Create your account</h1>
          <p className="sub">It takes less than a minute.</p>

          <form className="auth-form" onSubmit={submit}>
            <label className="field">
              Full name
              <input
                placeholder="Jane Doe"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </label>
            <label className="field">
              Email
              <input
                type="email"
                placeholder="you@campus.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>
            <div className="form-grid">
              <label className="field">
                Password
                <input
                  type="password"
                  placeholder="Min 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={6}
                  required
                />
              </label>
              <label className="field">
                Role
                <select value={role} onChange={(e) => setRole(e.target.value)}>
                  <option value="student">Student</option>
                  <option value="lecturer">Lecturer</option>
                </select>
              </label>
            </div>
            <label className="field">
              Department / programme (optional)
              <input
                placeholder="e.g. MSc Computer Science"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
              />
            </label>
            {error && <div className="alert error">{error}</div>}
            <button className="btn block" disabled={loading}>
              {loading ? 'Creating account…' : 'Create account'}
            </button>
          </form>

          <p className="muted small mt-16">
            Already registered? <a href="/login">Sign in</a>
          </p>
        </div>
      </main>
    </div>
  );
}
