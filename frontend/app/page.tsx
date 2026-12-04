'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getToken } from '@/lib/api';
import {
  BellIcon,
  BookIcon,
  CalendarIcon,
  SparklesIcon,
} from '@/components/icons';

const FEATURES = [
  {
    icon: <BookIcon />,
    title: 'Course catalog',
    body: 'Browse modules with schedules, capacities and lecturer details, then enroll in a click.',
  },
  {
    icon: <CalendarIcon />,
    title: 'Campus events',
    body: 'Discover workshops, seminars and career fairs and RSVP to save your spot.',
  },
  {
    icon: <SparklesIcon />,
    title: 'AI assistant',
    body: 'Get personalised recommendations and ask the campus chatbot anything.',
  },
  {
    icon: <BellIcon />,
    title: 'Smart notifications',
    body: 'Automatic alerts for every enrollment and RSVP, right when it happens.',
  },
];

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    if (getToken()) router.replace('/dashboard');
  }, [router]);

  return (
    <div className="landing">
      <nav className="landing-nav">
        <div className="brand" style={{ color: 'var(--text)', padding: 0 }}>
          <div className="brand-mark">C</div>
          <div>
            <div className="brand-name">CampusConnect</div>
            <div className="brand-sub" style={{ color: 'var(--muted)' }}>AI Platform</div>
          </div>
        </div>
        <div className="row">
          <a className="btn ghost" href="/login">Sign in</a>
          <a className="btn" href="/register">Get started</a>
        </div>
      </nav>

      <main className="landing-wrap">
        <section className="landing-hero">
          <span className="eyebrow">
            <SparklesIcon width={15} height={15} /> Powered by AI
          </span>
          <h1>
            Your campus life, <br />
            <span className="grad">connected and intelligent.</span>
          </h1>
          <p>
            CampusConnect AI brings courses, events, notifications and an AI study
            assistant into one modern platform built for students and lecturers.
          </p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <a className="btn" href="/register">Create free account</a>
            <a className="btn secondary" href="/login">I already have an account</a>
          </div>
        </section>

        <section className="feature-grid">
          {FEATURES.map((feature) => (
            <div className="feature" key={feature.title}>
              <div className="f-icon">{feature.icon}</div>
              <h3>{feature.title}</h3>
              <p>{feature.body}</p>
            </div>
          ))}
        </section>

        <section className="landing-cta">
          <h2>Ready to explore your campus?</h2>
          <p>Join in seconds and let the AI assistant guide your next step.</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <a className="btn secondary" href="/register">Get started now</a>
          </div>
        </section>

        <footer className="landing-footer">
          CampusConnect AI · A cloud-native microservices coursework project
        </footer>
      </main>
    </div>
  );
}
