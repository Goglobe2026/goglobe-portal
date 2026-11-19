'use client';
import { useAppData } from '@/lib/AppDataContext';
import { projectOfSession } from '@/lib/projects';
import { Panel } from '@/components/ui/Kit';

// Shown on the home page of a project that has nothing in it yet (Education Consultancy at the start): says plainly that
// it is a separate, empty workspace, and walks through the first steps. Disappears once the project has real data.
const go = (tab: string) => window.dispatchEvent(new CustomEvent('goto-tab', { detail: tab }));
const STEPS: { n: number; title: string; text: string; tab: string; label: string }[] = [
  { n: 1, title: 'Add the team', text: 'Counsellors, documentation and finance staff who will work on this project.', tab: 'hr', label: 'Open HR Department' },
  { n: 2, title: 'Set the prices', text: 'Service charges and partner fees for this project — separate from visit-visa prices.', tab: 'pricing', label: 'Open Pricing by Country' },
  { n: 3, title: 'Open the accounts', text: 'Add this project’s cash and bank accounts so its money is kept in its own books.', tab: 'accounts', label: 'Open Daily Book' },
  { n: 4, title: 'Start taking enquiries', text: 'Add the first leads, or connect a lead source, and open client files as students sign.', tab: 'leads', label: 'Open Leads' },
];

export function ProjectStart() {
  const { session, leads, cases, team, transactions, bankAccounts } = useAppData();
  const p = projectOfSession(session);
  const empty = !leads.length && !cases.length && !transactions.length && !bankAccounts.length && team.length <= 0;
  if (p.id === 'visit' || !empty) return null;
  return (
    <div className="mb-7 rise-2" data-testid="project-start">
      <Panel title={`${p.name} — a new, empty workspace`} subtitle="Nothing from Visit Visa Consultancy is here, and nothing you add here will appear there" testid="project-start-panel">
        <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))' }}>
          {STEPS.map(x => (
            <button key={x.n} onClick={() => go(x.tab)} data-testid={`ps-step-${x.n}`} className="text-left rounded-xl px-3.5 py-3 hover:shadow-md transition-shadow"
              style={{ background: '#FFFBF1', border: '1px dashed #E0B04F', cursor: 'pointer' }}>
              <div className="text-[13.5px] font-semibold"><span className="mr-1.5" style={{ color: p.tone }}>{x.n}.</span>{x.title}</div>
              <div className="text-[12.5px] text-[var(--muted)] mt-0.5">{x.text}</div>
              <div className="text-[12px] font-semibold mt-1.5" style={{ color: p.tone }}>{x.label} →</div>
            </button>
          ))}
        </div>
      </Panel>
    </div>
  );
}
