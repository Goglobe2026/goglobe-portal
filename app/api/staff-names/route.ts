import { NextRequest, NextResponse } from 'next/server';
import { readCollection, runInProject, PROJECT_IDS, isProjectId } from '@/lib/store';

// Deliberately minimal: the login screen needs to show "who can sign in,"
// but a signed-out visitor should never be able to pull salaries, PINs,
// phone numbers, etc. This strips everything down to id/name/role only.
// Each project has its own team and its own sign-in door, so the list is for ONE project (?project=education); a door never receives the other project's names.
export async function GET(req: NextRequest) {
  const asked = req.nextUrl.searchParams.get('project');
  const minimal: { id: string; name: string; role: string; project: string }[] = [];
  for (const project of PROJECT_IDS) {
    if (isProjectId(asked) && project !== asked) continue;
    const team = runInProject(project, () => readCollection('team'));
    // Only show people who can actually still sign in — someone marked
    // Resigned or Terminated shouldn't appear as a login option, even though
    // their historical records stay intact everywhere else.
    for (const t of team) {
      if (!t.employmentStatus || t.employmentStatus === 'Active' || t.employmentStatus === 'On Leave') minimal.push({ id: t.id, name: t.name, role: t.role, project });
    }
  }
  return NextResponse.json(minimal);
}
