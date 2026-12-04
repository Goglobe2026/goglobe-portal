'use client';
import { useState } from 'react';
import { PERSONAL_CATEGORY } from '@/lib/finance';
import { Modal } from '@/components/ui/Primitives';
import { Panel } from '@/components/ui/Kit';
import { EntryModal } from './DailyBookForms';

// "What do you want to do?" — the front door of Finance. Every everyday job is one big plain button, so nobody has
// to know which screen or which tab it lives in. The three money buttons open the same entry form as the Daily Book.

type Job =
  | { kind: 'in' | 'out' | 'move'; cat?: string }
  | { go: string; view?: string };

const JOBS: { id: string; icon: string; title: string; hint: string; tone: string; job: Job }[] = [
  { id: 'in',       icon: '⬇️', title: 'Money in',        hint: 'Money received',                    tone: '#0B6E4F', job: { kind: 'in' } },
  { id: 'out',      icon: '⬆️', title: 'Money out',       hint: 'Rent, salary, bills, ads, fees',    tone: '#B5433A', job: { kind: 'out' } },
  { id: 'move',     icon: '🔁', title: 'Move money',      hint: 'Cash ↔ bank ↔ savings',             tone: '#2B5FAE', job: { kind: 'move' } },
  { id: 'loan',     icon: '🤝', title: 'Loans',           hint: 'Given, taken or paid back',         tone: '#9A6212', job: { go: 'accounts', view: 'loans' } },
  { id: 'personal', icon: '👤', title: 'Personal',        hint: 'Taken for personal use',            tone: '#6B4FA3', job: { kind: 'out', cat: PERSONAL_CATEGORY } },
  { id: 'pay',      icon: '💼', title: 'Salaries & bonuses', hint: 'Pay run, rewards, targets',      tone: '#0B6E4F', job: { go: 'payroll' } },
  { id: 'commission', icon: '🏅', title: 'Pay commission', hint: 'Pick clients, add to salary',      tone: '#8A5A12', job: { go: 'commission' } },
  { id: 'owed',     icon: '⏳', title: 'Who owes us',     hint: 'Balances and reminders',            tone: '#C9731E', job: { go: 'billing' } },
  { id: 'accounts', icon: '🏦', title: 'Account balances', hint: 'Every account and statement',      tone: '#1F7A8C', job: { go: 'accounts', view: 'accounts' } },
  { id: 'month',    icon: '🔒', title: 'Close the month', hint: 'Check, lock, carry forward',        tone: '#3B4A8C', job: { go: 'closing' } },
];

export function openBooksView(view: string) { try { sessionStorage.setItem('books-view', view); } catch { /* ignore */ } }

export function FinanceActions({ go }: { go: (tab: string) => void }) {
  const [modal, setModal] = useState<null | { kind: 'in' | 'out' | 'move'; cat?: string }>(null);
  function run(job: Job) {
    if ('kind' in job) { setModal({ kind: job.kind, cat: job.cat }); return; }
    if (job.view) openBooksView(job.view);
    go(job.go);
  }
  return (
    <Panel title="What do you want to do?" subtitle="Press one — that is all" testid="fin-actions">
      <div className="grid gap-3 grid-cols-5 max-lg:grid-cols-4 max-md:grid-cols-2" data-testid="fin-job-grid">
        {JOBS.map(j => (
          <button key={j.id} onClick={() => run(j.job)} data-testid={`fa-${j.id}`}
            className="rounded-2xl px-3 py-4 transition-all hover:-translate-y-0.5 hover:shadow-lg flex flex-col items-center text-center gap-1.5"
            style={{ background: `color-mix(in srgb, ${j.tone} 6%, white)`, border: `1px solid color-mix(in srgb, ${j.tone} 22%, white)`, cursor: 'pointer' }}>
            <span className="w-12 h-12 rounded-full flex items-center justify-center text-[22px]" style={{ background: `color-mix(in srgb, ${j.tone} 14%, white)` }} aria-hidden>{j.icon}</span>
            <span className="text-[14.5px] font-bold leading-tight" style={{ color: j.tone }}>{j.title}</span>
            <span className="text-[11.5px] leading-snug text-[var(--muted)]">{j.hint}</span>
          </button>
        ))}
      </div>
      <div className="flex gap-2 flex-wrap mt-4 text-[12.5px]" data-testid="fin-rhythm">
        {[['Every day', 'write what came in and went out'], ['A client owes', 'send a reminder'], ['On the 1st', 'close last month']].map(([a, b], i) => (
          <span key={a} className="rounded-full px-3 py-1.5" style={{ background: 'var(--accent-soft)', color: '#33405a' }}><b>{i + 1}. {a}</b> — {b}</span>
        ))}
      </div>
      <Modal open={!!modal} onClose={() => setModal(null)}>
        {modal && <EntryModal kind={modal.kind} startCategory={modal.cat} onClose={() => setModal(null)} go={go} />}
      </Modal>
    </Panel>
  );
}
