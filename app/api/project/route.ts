import { NextRequest, NextResponse } from 'next/server';
import { verifySessionToken, createSessionToken, SESSION_COOKIE } from '@/lib/session';
import { readCollection, runInProject, isProjectId, PROJECT_IDS } from '@/lib/store';
import { projectOfSession } from '@/lib/projectScope';
import type { Lead, TeamMember } from '@/lib/types';

// Projects — which one am I working in, and (Head Manager only) switch to another.
// Switching writes a new signed session cookie; the browser then reloads, so nothing from one project can linger on screen in another.

function sessionOf(req: NextRequest) { return verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value); }

export async function GET(req: NextRequest) {
  const session = sessionOf(req);
  if (!session) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const current = projectOfSession(session);
  // The Head Manager sees a short summary of every project for the project cards; a team member only learns their own.
  if (session.type !== 'ceo') return NextResponse.json({ current, projects: [{ id: current }] });
  const projects = PROJECT_IDS.map(id => runInProject(id, () => {
    const cases = (readCollection('cases') as unknown[]).length;
    const openLeads = (readCollection('leads') as Lead[]).filter(l => !['Converted', 'Lost'].includes(l.stage)).length;
    const team = (readCollection('team') as TeamMember[]).filter(t => !t.employmentStatus || t.employmentStatus === 'Active').length;
    return { id, cases, openLeads, team };
  }));
  return NextResponse.json({ current, projects }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  const session = sessionOf(req);
  if (!session) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  if (session.type !== 'ceo') return NextResponse.json({ error: 'Only the Head Manager can switch projects' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  if (!isProjectId(body?.project)) return NextResponse.json({ error: 'Unknown project' }, { status: 400 });
  const token = createSessionToken({ type: 'ceo', project: body.project });
  const res = NextResponse.json({ ok: true, current: body.project });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: 'lax', path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 60 * 60 * 12,
  });
  return res;
}
