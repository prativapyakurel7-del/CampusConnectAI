'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Course, EventItem, Recommendation } from '@/lib/types';
import { Badge, EmptyState, PageHead, Spinner } from '@/components/ui';
import { MessageContent } from '@/components/MessageContent';
import {
  ArrowRightIcon,
  BookIcon,
  CalendarIcon,
  SparklesIcon,
} from '@/components/icons';

interface ChatMessage {
  role: 'user' | 'ai';
  text: string;
}

interface HistoryMessage {
  id: string;
  role: string;
  content: string;
  created_at: string;
}

interface Conversation {
  id: string;
  title: string;
  message_count: number;
  created_at: string;
  updated_at: string;
}

const GREETING: ChatMessage = {
  role: 'ai',
  text: "Hi! I'm your CampusConnect assistant. Ask me about courses, events, or ask for a study suggestion.",
};

function toChatLog(rows: HistoryMessage[]): ChatMessage[] {
  if (rows.length === 0) return [GREETING];
  return rows.map((row) => ({
    role: row.role === 'user' ? 'user' : 'ai',
    text: row.content,
  }));
}

export default function AssistantPage() {
  const { user } = useAuth();
  const [recos, setRecos] = useState<Recommendation | null>(null);
  const [enrolled, setEnrolled] = useState<Course[]>([]);
  const [rsvps, setRsvps] = useState<EventItem[]>([]);
  const [interests, setInterests] = useState('');
  const [loadingRecos, setLoadingRecos] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loadingConvo, setLoadingConvo] = useState(false);
  const [chatLog, setChatLog] = useState<ChatMessage[]>([GREETING]);
  const [chatInput, setChatInput] = useState('');
  const [sending, setSending] = useState(false);
  const [llmOnline, setLlmOnline] = useState<boolean | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const loadMine = useCallback(async () => {
    const [en, rs] = await Promise.all([
      api<Course[]>('/enrollments/mine'),
      api<EventItem[]>('/rsvps/mine'),
    ]);
    setEnrolled(en);
    setRsvps(rs);
  }, []);

  const getRecommendations = useCallback(async () => {
    setLoadingRecos(true);
    try {
      const list = interests
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const data = await api<Recommendation>('/ai/recommend', {
        method: 'POST',
        body: JSON.stringify({ interests: list }),
      });
      setRecos(data);
    } catch {
      /* ignore */
    } finally {
      setLoadingRecos(false);
    }
  }, [interests]);

  const loadConversations = useCallback(async () => {
    try {
      const list = await api<Conversation[]>('/ai/conversations');
      setConversations(list);
      return list;
    } catch {
      return [];
    }
  }, []);

  const openConversation = useCallback(async (id: string) => {
    setActiveId(id);
    setLoadingConvo(true);
    try {
      const rows = await api<HistoryMessage[]>(`/ai/conversations/${id}/messages`);
      setChatLog(toChatLog(rows));
    } catch {
      setChatLog([GREETING]);
    } finally {
      setLoadingConvo(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    loadMine().catch(() => {});
    getRecommendations();
    (async () => {
      const list = await loadConversations();
      if (list.length > 0) await openConversation(list[0].id);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [chatLog, sending, loadingConvo]);

  useEffect(() => {
    api<{ llm: boolean }>('/ai/status')
      .then((status) => setLlmOnline(status.llm))
      .catch(() => setLlmOnline(false));
  }, []);

  function newChat() {
    if (sending) return;
    setActiveId(null);
    setChatLog([GREETING]);
    setChatInput('');
  }

  function selectConversation(id: string) {
    if (sending || id === activeId) return;
    openConversation(id);
  }

  async function removeConversation(id: string) {
    try {
      await api(`/ai/conversations/${id}`, { method: 'DELETE' });
    } catch {
      /* ignore */
    }
    const list = await loadConversations();
    if (activeId === id) {
      if (list.length > 0) await openConversation(list[0].id);
      else newChat();
    }
  }

  async function enroll(id: string) {
    setBusyId(id);
    try {
      await api(`/courses/${id}/enroll`, { method: 'POST' });
      await Promise.all([loadMine(), getRecommendations()]);
    } catch {
      /* ignore */
    } finally {
      setBusyId(null);
    }
  }

  async function rsvp(id: string) {
    setBusyId(id);
    try {
      await api(`/events/${id}/rsvp`, { method: 'POST' });
      await Promise.all([loadMine(), getRecommendations()]);
    } catch {
      /* ignore */
    } finally {
      setBusyId(null);
    }
  }

  async function send() {
    const message = chatInput.trim();
    if (!message || sending) return;
    setChatInput('');
    setChatLog((prev) => [...prev, { role: 'user', text: message }]);
    setSending(true);
    try {
      const data = await api<{
        answer: string;
        conversation_id?: string | null;
        title?: string | null;
      }>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ message, conversation_id: activeId }),
      });
      setChatLog((prev) => [...prev, { role: 'ai', text: data.answer }]);
      if (data.conversation_id) {
        if (data.conversation_id !== activeId) setActiveId(data.conversation_id);
        await loadConversations();
      }
    } catch (err: any) {
      setChatLog((prev) => [
        ...prev,
        { role: 'ai', text: `Sorry, something went wrong: ${err.message}` },
      ]);
    } finally {
      setSending(false);
    }
  }

  const enrolledIds = new Set(enrolled.map((c) => c.id));
  const rsvpIds = new Set(rsvps.map((e) => e.id));
  const activeTitle =
    conversations.find((c) => c.id === activeId)?.title || 'New chat';

  return (
    <div>
      <PageHead
        title="AI assistant"
        subtitle="Personalised recommendations and an always-on campus chatbot."
      />

      <div className="assistant-grid">
        <div className="card">
          <div className="between mb-16">
            <h2 className="section-title" style={{ marginBottom: 0 }}>
              <SparklesIcon width={18} height={18} style={{ verticalAlign: '-3px', marginRight: 6 }} />
              Recommended for you
            </h2>
            <button className="btn secondary sm" onClick={getRecommendations} disabled={loadingRecos}>
              {loadingRecos ? 'Thinking…' : 'Refresh'}
            </button>
          </div>

          <div className="row mb-16">
            <div className="search">
              <input
                placeholder="Add interests, e.g. cloud, AI, security"
                value={interests}
                onChange={(e) => setInterests(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') getRecommendations();
                }}
              />
            </div>
            <button className="btn sm" onClick={getRecommendations} disabled={loadingRecos}>
              Apply
            </button>
          </div>

          {loadingRecos && !recos ? (
            <div className="center-screen" style={{ minHeight: 160 }}>
              <Spinner />
            </div>
          ) : !recos ? (
            <EmptyState icon={<SparklesIcon />} title="No recommendations yet" />
          ) : (
            <div className="stack" style={{ gap: 20 }}>
              <div>
                <div className="section-title">Courses</div>
                {recos.courses.length === 0 ? (
                  <p className="muted small">Enroll in all courses to unlock new picks.</p>
                ) : (
                  <div className="list">
                    {recos.courses.map((c) => (
                      <div className="list-row" key={c.id}>
                        <div className="notif-icon"><BookIcon width={18} height={18} /></div>
                        <div className="grow">
                          <div className="title">{c.title}</div>
                          <div className="desc">{c.reason}</div>
                        </div>
                        <button
                          className={`btn sm ${enrolledIds.has(c.id) ? 'secondary' : ''}`}
                          disabled={enrolledIds.has(c.id) || busyId === c.id}
                          onClick={() => enroll(c.id)}
                        >
                          {enrolledIds.has(c.id) ? 'Enrolled' : 'Enroll'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="section-title">Events</div>
                {recos.events.length === 0 ? (
                  <p className="muted small">No event suggestions right now.</p>
                ) : (
                  <div className="list">
                    {recos.events.map((e) => (
                      <div className="list-row" key={e.id}>
                        <div className="notif-icon"><CalendarIcon width={18} height={18} /></div>
                        <div className="grow">
                          <div className="title">{e.title}</div>
                          <div className="desc">{e.reason}</div>
                        </div>
                        <button
                          className={`btn sm ${rsvpIds.has(e.id) ? 'secondary' : ''}`}
                          disabled={rsvpIds.has(e.id) || busyId === e.id}
                          onClick={() => rsvp(e.id)}
                        >
                          {rsvpIds.has(e.id) ? 'Going' : 'RSVP'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="card">
          <div className="chat-shell">
            <aside className="conv-sidebar">
              <button className="btn sm conv-new" onClick={newChat} disabled={sending}>
                + New chat
              </button>
              <div className="conv-list">
                {conversations.length === 0 ? (
                  <p className="muted tiny conv-empty">No chats yet</p>
                ) : (
                  conversations.map((c) => (
                    <div
                      key={c.id}
                      className={`conv-item ${activeId === c.id ? 'active' : ''}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => selectConversation(c.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') selectConversation(c.id);
                      }}
                    >
                      <span className="conv-title">{c.title}</span>
                      <button
                        type="button"
                        className="conv-del"
                        aria-label="Delete conversation"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeConversation(c.id);
                        }}
                      >
                        ×
                      </button>
                    </div>
                  ))
                )}
              </div>
            </aside>

            <div className="chat-main">
              <div className="between" style={{ marginBottom: 10 }}>
                <h2
                  className="section-title"
                  style={{
                    marginBottom: 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    maxWidth: '70%',
                  }}
                >
                  {activeTitle}
                </h2>
                <Badge tone={llmOnline ? 'green' : 'amber'}>
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      background: llmOnline ? '#10b981' : '#f59e0b',
                    }}
                  />
                  {llmOnline === null ? 'Checking…' : llmOnline ? 'Online' : 'Offline'}
                </Badge>
              </div>

              <div className="chat-window" ref={scrollRef}>
                {loadingConvo ? (
                  <div className="center-screen" style={{ minHeight: 160 }}>
                    <Spinner />
                  </div>
                ) : (
                  <>
                    {chatLog.map((m, i) => (
                      <div key={i} className={`chat-bubble ${m.role}`}>
                        <MessageContent text={m.text} />
                      </div>
                    ))}
                    {sending && (
                      <div className="chat-bubble ai">
                        <Spinner />
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="chat-input">
                <input
                  placeholder="Ask about courses, events or study tips…"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') send();
                  }}
                />
                <button className="btn" onClick={send} disabled={sending || !chatInput.trim()}>
                  Send <ArrowRightIcon width={15} height={15} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
