'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { api, setToken } from '@/lib/api';
import { CheckIcon, SparklesIcon } from '@/components/icons';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const data = await api<{ token: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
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
            Welcome back to your campus.
          </h1>
          <div className="points">
            {[
              'Enroll in courses and track your modules',
              'Discover and RSVP to campus events',
              'Get AI recommendations tailored to you',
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
          <h1>Sign in</h1>
          <p className="sub">Use your campus account to continue.</p>

          <form className="auth-form" onSubmit={submit}>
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
            <label className="field">
              Password
              <input
                type="password"
                placeholder="Your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>
            {error && <div className="alert error">{error}</div>}
            <button className="btn block" disabled={loading}>
              {loading ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <p className="muted small mt-16">
            New here? <a href="/register">Create an account</a>
          </p>
        </div>
      </main>
    </div>
  );
}
