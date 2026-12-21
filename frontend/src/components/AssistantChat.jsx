import { useEffect, useRef, useState } from 'react';
import client from '../api/client';
import { useToast } from '../context/ToastContext';
import { errorMessage, formatINR } from '../utils/format';
import { paymentLabel } from '../utils/payment';
import { CheckIcon, SendIcon, SparklesIcon, XIcon } from './Icons';

const SUGGESTIONS = [
  'Where did I spend most this month?',
  'How are my budgets?',
  'Can I afford a ₹5,000 phone?',
  '250 swiggy',
];

const GREETING = {
  role: 'assistant',
  text: "Hi! I'm your money assistant. Ask me about your spending, budgets or goals — or just type \"250 swiggy\" and I'll add it for you.",
};

/** Render **bold** and line breaks from assistant replies, nothing else. */
function RichText({ text }) {
  return String(text).split('\n').map((line, i) => (
    <span key={i} className="block">
      {line.split(/(\*\*[^*]+\*\*|_[^_]+_)/g).map((part, j) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          return <strong key={j}>{part.slice(2, -2)}</strong>;
        }
        if (part.startsWith('_') && part.endsWith('_') && part.length > 2) {
          return <em key={j} className="text-muted">{part.slice(1, -1)}</em>;
        }
        return part;
      })}
      {line === '' ? ' ' : null}
    </span>
  ));
}

export default function AssistantChat() {
  const { toast, toastError } = useToast();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([GREETING]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
      inputRef.current?.focus();
    }
  }, [open, messages, busy]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    if (open) document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const send = async (raw) => {
    const text = String(raw ?? input).trim();
    if (!text || busy) return;
    setInput('');
    const history = messages
      .filter((m) => !m.quickAdd)
      .slice(-8)
      .map((m) => ({ role: m.role, text: m.text }));
    setMessages((prev) => [...prev, { role: 'user', text }]);
    setBusy(true);
    try {
      const { data } = await client.post('/ai/chat', { message: text, history });
      setMessages((prev) => [...prev, {
        role: 'assistant',
        text: data.reply,
        quickAdd: data.mode === 'quick_add' ? data.quick_add : null,
        mode: data.mode,
      }]);
    } catch (err) {
      setMessages((prev) => [...prev, {
        role: 'assistant',
        text: errorMessage(err, 'Something went wrong. Is the backend running?'),
      }]);
    } finally {
      setBusy(false);
    }
  };

  const confirmQuickAdd = async (index, draft) => {
    try {
      await client.post('/transactions', {
        category_id: draft.category_id,
        type: draft.type,
        amount: draft.amount,
        note: draft.note,
        transaction_date: draft.transaction_date,
        payment_method: draft.payment_method,
      });
      toast(`Added: ${draft.note} ${formatINR(draft.amount)}`);
      setMessages((prev) => prev.map((m, i) => (i === index
        ? { ...m, quickAdd: null, text: `Done — added ${draft.note} (${draft.category_name}) for ${formatINR(draft.amount)}. Anything else?` }
        : m)));
      window.dispatchEvent(new CustomEvent('aft:transaction-added'));
    } catch (err) {
      toastError(errorMessage(err, 'Could not add that transaction.'));
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Close money assistant' : 'Open money assistant'}
        className="fixed bottom-24 right-4 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-accent-ink shadow-pop transition-transform duration-200 hover:scale-105 active:scale-95 md:bottom-6 md:right-6"
      >
        {open ? <XIcon className="animate-icon-swap h-6 w-6" /> : <SparklesIcon className="animate-icon-swap h-6 w-6" />}
      </button>

      {open && (
        <section
          aria-label="Money assistant"
          className="animate-chat-in fixed bottom-[11rem] right-4 z-50 flex max-h-[min(34rem,calc(100dvh-13rem))] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-[20px] border border-border bg-surface shadow-pop md:bottom-24 md:right-6 md:max-h-[min(36rem,calc(100dvh-8rem))]"
        >
          <header className="flex items-center gap-3 border-b border-border bg-surface px-4 py-3.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-[11px] bg-accent text-accent-ink" aria-hidden="true">
              <SparklesIcon className="h-5 w-5" />
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-bold text-ink">Money Assistant</span>
              <span className="block text-xs text-muted">Answers from your real numbers</span>
            </span>
            <button type="button" className="icon-btn ml-auto" onClick={() => setOpen(false)} aria-label="Close assistant">
              <XIcon className="h-4 w-4" />
            </button>
          </header>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-bg px-4 py-4">
            {messages.map((m, i) => (
              <div key={i} className={`animate-msg-in flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'rounded-br-md bg-accent text-accent-ink'
                      : 'rounded-bl-md border border-border bg-surface text-ink shadow-card'
                  }`}
                >
                  <RichText text={m.text} />
                  {m.quickAdd && (
                    <div className="mt-3 rounded-xl border border-accent/30 bg-accent-soft px-3 py-2.5">
                      <p className="text-sm text-ink">
                        <span className="font-semibold">{m.quickAdd.note}</span>
                        {' · '}{m.quickAdd.category_name}
                        {' · '}{paymentLabel(m.quickAdd.payment_method)}
                        {' · '}<span className="tnum font-semibold">
                          {m.quickAdd.type === 'income' ? '+' : '−'}{formatINR(m.quickAdd.amount)}
                        </span>
                      </p>
                      <div className="mt-2.5 flex gap-2">
                        <button type="button" className="btn-primary px-3 py-1.5 text-[13px]" onClick={() => confirmQuickAdd(i, m.quickAdd)}>
                          <CheckIcon className="h-3.5 w-3.5" /> Add it
                        </button>
                        <button
                          type="button"
                          className="btn-secondary px-3 py-1.5 text-[13px]"
                          onClick={() => setMessages((prev) => prev.map((x, j) => (j === i ? { ...x, quickAdd: null, text: 'Okay, skipped. Anything else?' } : x)))}
                        >
                          Skip
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
            {busy && (
              <div className="animate-msg-in flex justify-start" aria-label="Assistant is typing">
                <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-md border border-border bg-surface px-4 py-3 shadow-card">
                  <span className="typing-dot h-2 w-2 rounded-full bg-muted" />
                  <span className="typing-dot h-2 w-2 rounded-full bg-muted" />
                  <span className="typing-dot h-2 w-2 rounded-full bg-muted" />
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-border bg-surface px-3 pb-3 pt-2.5">
            <div className="mb-2.5 flex flex-wrap gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={busy}
                  onClick={() => send(s)}
                  className="rounded-full border border-border bg-surface-2 px-3 py-1.5 text-xs font-medium text-ink transition hover:border-accent hover:text-accent disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => { e.preventDefault(); send(); }}
              className="flex items-center gap-2"
            >
              <label className="sr-only" htmlFor="assistant-input">Ask your money assistant</label>
              <input
                id="assistant-input"
                ref={inputRef}
                className="input flex-1 rounded-full px-4"
                type="text"
                placeholder='Ask, or type "250 swiggy"…'
                value={input}
                onChange={(e) => setInput(e.target.value)}
                autoComplete="off"
              />
              <button
                type="submit"
                disabled={busy || !input.trim()}
                aria-label="Send message"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink transition hover:bg-accent-hover active:scale-95 disabled:opacity-50"
              >
                <SendIcon className="h-4.5 w-4.5 h-[18px] w-[18px]" />
              </button>
            </form>
          </div>
        </section>
      )}
    </>
  );
}
