'use client';

import { useEffect, useRef, useState } from 'react';

interface Segment {
  type: 'text' | 'code';
  content: string;
  language?: string;
}

const FENCE = /```([a-zA-Z0-9_+.-]*)\n?([\s\S]*?)```/g;

function looksLikeCode(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<html')) return true;
  const lines = trimmed.split('\n').filter((line) => line.trim());
  if (lines.length < 2) return false;
  const tagLines = lines.filter((line) =>
    /^\s*<\/?[a-zA-Z][\w-]*(\s|>|\/)/.test(line)
  ).length;
  return tagLines / lines.length > 0.6;
}

function parse(text: string): Segment[] {
  if (!text.includes('```') && looksLikeCode(text)) {
    return [{ type: 'code', content: text.trim(), language: 'html' }];
  }

  const segments: Segment[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  FENCE.lastIndex = 0;
  while ((match = FENCE.exec(text)) !== null) {
    if (match.index > last) {
      segments.push({ type: 'text', content: text.slice(last, match.index) });
    }
    segments.push({
      type: 'code',
      language: (match[1] || 'code').toLowerCase(),
      content: match[2].replace(/\n$/, ''),
    });
    last = match.index + match[0].length;
  }
  if (last < text.length) {
    segments.push({ type: 'text', content: text.slice(last) });
  }
  if (segments.length === 0) {
    segments.push({ type: 'text', content: text });
  }
  return segments;
}

function CodeBlock({ code, language }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function copy() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(code);
    } catch {
      const area = document.createElement('textarea');
      area.value = code;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.focus();
      area.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(area);
      }
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="code-block">
      <div className="code-head">
        <span className="code-lang">{language || 'code'}</span>
        <button type="button" className="code-copy" onClick={copy}>
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function MessageContent({ text }: { text: string }) {
  const segments = parse(text);
  return (
    <div className="msg-content">
      {segments.map((segment, index) =>
        segment.type === 'code' ? (
          <CodeBlock key={index} code={segment.content} language={segment.language} />
        ) : (
          <span key={index} className="msg-text">
            {segment.content}
          </span>
        )
      )}
    </div>
  );
}
