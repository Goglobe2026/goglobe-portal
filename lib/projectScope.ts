import type { NextRequest } from 'next/server';
import { verifySessionToken, SESSION_COOKIE } from './session';
import { runInProject, isProjectId, DEFAULT_PROJECT } from './store';
import type { Session } from './types';

// Which project (Visit Visa Consultancy / Education Consultancy) a signed-in person works in. It is written into
// the signed session cookie, so a browser cannot change it by hand: the Head Manager changes it through
// /api/project, and a team member is always in the project their team belongs to.
export function projectOfSession(s: Session | null): string {
  return s && isProjectId(s.project) ? s.project : DEFAULT_PROJECT;
}

/** Wraps an API handler so everything it reads or writes belongs to the caller's project — and only that project. */
export function scoped<A extends unknown[], R>(handler: (req: NextRequest, ...rest: A) => R) {
  return (req: NextRequest, ...rest: A): R => {
    const session = verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
    return runInProject(projectOfSession(session), () => handler(req, ...rest));
  };
}
