import type { Session, TeamMember } from './types';

// The firm runs projects, and each project is a SEPARATE workspace with its own data — leads, client files, staff,
// accounts, everything. Choosing a project shows that project's data and nothing else; the other one stays out of sight.
//   • Visit Visa Consultancy — the existing business. All the data that was in the portal before projects belongs to it.
//   • Education Consultancy (Study Visa Consultancy) — a new workspace that starts completely empty.
// The data itself is split on the server (lib/store.ts); this file is only the names and a few helpers.

export interface Project { id: string; name: string; short: string; blurb: string; tone: string; isNew?: boolean }

export const PROJECTS: Project[] = [
  { id: 'visit', name: 'Visit Visa Consultancy', short: 'Visit Visa', tone: 'hsl(152 58% 30%)',
    blurb: 'Visit, tourist and business visas — leads, client files, appointments, payments and the teams that run them.' },
  { id: 'education', name: 'Education Consultancy', short: 'Education', tone: 'hsl(32 80% 40%)', isNew: true,
    blurb: 'Study visas and admissions (Study Visa Consultancy) — its own empty workspace: its own leads, files, team and books.' },
];

export const LIVE_PROJECT = PROJECTS[0];

export function projectById(id?: string): Project { return PROJECTS.find(p => p.id === id) || LIVE_PROJECT; }
/** The project a signed-in person is working in. Older sessions have none — that is Visit Visa Consultancy. */
export function projectOfSession(s: Session | null | undefined): Project { return projectById(s?.project); }

/** Switches the Head Manager to another project. The page reloads on the home screen so nothing from the old project stays on screen. */
export async function switchProject(id: string): Promise<boolean> {
  try {
    const r = await fetch('/api/project', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: id }) });
    if (!r.ok) return false;
    window.location.assign('/');
    return true;
  } catch { return false; }
}

/** Active staff counted per department — the "teams working on the project". */
export function teamsOf(team: Pick<TeamMember, 'department' | 'employmentStatus'>[]): { department: string; count: number }[] {
  const by = new Map<string, number>();
  for (const t of team) {
    if (t.employmentStatus && t.employmentStatus !== 'Active') continue;
    const d = (t.department || 'Other').trim() || 'Other';
    by.set(d, (by.get(d) || 0) + 1);
  }
  return [...by.entries()].map(([department, count]) => ({ department, count })).sort((a, b) => b.count - a.count || a.department.localeCompare(b.department));
}
