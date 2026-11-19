'use client';
import { useEffect, useMemo, useState } from 'react';
import { useAppData } from '@/lib/AppDataContext';
import { PROJECTS, projectOfSession, switchProject, teamsOf } from '@/lib/projects';
import { Icon } from '@/components/ui/icons';

// The top of the home page: the firm's projects. Each one is its own workspace with its own data; pressing a project
// opens it. The team chips below are the teams working on the project you are in now.
type Summary = { id: string; cases: number; openLeads: number; team: number };

export function ProjectsStrip({ onOpen }: { onOpen: (id: string) => void }) {
  const { session, team } = useAppData();
  const current = projectOfSession(session);
  const canSwitch = session?.type === 'ceo';
  const [summary, setSummary] = useState<Summary[]>([]);
  const [switching, setSwitching] = useState('');
  useEffect(() => {
    let live = true;
    fetch('/api/project', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => { if (live && j?.projects) setSummary(j.projects); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const teams = useMemo(() => teamsOf(team), [team]);
  const shown = canSwitch ? PROJECTS : PROJECTS.filter(p => p.id === current.id);
  async function open(id: string) {
    if (id === current.id) { onOpen('dashboard'); return; }
    if (!canSwitch || switching) return;
    setSwitching(id);
    if (!(await switchProject(id))) setSwitching('');
  }
  return (
    <div className="mb-7 rise-2" data-testid="projects-strip">
      <div className="text-[12px] font-bold uppercase tracking-[.12em] text-[var(--muted)] mb-2.5">{canSwitch ? 'Your projects — each one is its own workspace' : 'Your project'}</div>
      <div className="grid gap-4 max-md:grid-cols-1" style={{ gridTemplateColumns: `repeat(${Math.min(2, shown.length)}, minmax(0, 1fr))` }}>
        {shown.map(p => {
          const here = p.id === current.id;
          const s = summary.find(x => x.id === p.id);
          return (
            <button key={p.id} onClick={() => open(p.id)} data-testid={`project-${p.id}`} data-current={here ? '1' : '0'} disabled={!!switching}
              className="text-left rounded-[20px] bg-white p-5 transition-all hover:-translate-y-0.5 flex flex-col gap-2"
              style={{ border: here ? `2px solid ${p.tone}` : '1px solid var(--line)', boxShadow: here ? '0 18px 36px -22px rgba(20,33,61,.45)' : '0 10px 24px -22px rgba(20,33,61,.3)', cursor: 'pointer', opacity: switching && switching !== p.id ? 0.6 : 1 }}>
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-xl flex items-center justify-center flex-none" style={{ background: `color-mix(in srgb, ${p.tone} 12%, white)`, color: p.tone }}>
                  <Icon id={p.id === 'visit' ? 'visa' : 'education'} size={22} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-[18px] font-semibold leading-tight">{p.name}</div>
                  <div className="text-[12px] font-bold uppercase tracking-[.1em]" style={{ color: p.tone }} data-testid={`project-${p.id}-status`}>
                    {here ? 'You are working here' : switching === p.id ? 'Opening…' : 'Press to open this workspace'}
                  </div>
                </div>
              </div>
              <div className="text-[13px] text-[var(--muted)]">{p.blurb}</div>
              {s && canSwitch
                ? <div className="text-[12.5px] mt-1" data-testid={`project-${p.id}-counts`}><b>{s.cases}</b> client files · <b>{s.openLeads}</b> open leads · <b>{s.team}</b> team members</div>
                : null}
            </button>
          );
        })}
      </div>
      <div className="mt-3.5 flex items-center gap-2 flex-wrap" data-testid="project-teams">
        <span className="text-[12.5px] text-[var(--muted)] mr-1">Teams working on {current.name}:</span>
        {teams.length > 0
          ? teams.map(t => <button key={t.department} className="chip" style={{ cursor: 'pointer' }} onClick={() => onOpen('hr')} title="Open the team directory">{t.department} · {t.count}</button>)
          : <span className="text-[12.5px] text-[var(--muted)]">no team added yet — add them in HR Department</span>}
      </div>
    </div>
  );
}
