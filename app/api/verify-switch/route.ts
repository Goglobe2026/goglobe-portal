import { NextRequest, NextResponse } from 'next/server';
import { verifySessionToken, SESSION_COOKIE } from '@/lib/session';
import { readVerifySwitch, writeVerifySwitch } from '@/lib/verifySwitch';

export const dynamic = 'force-dynamic';

// Reading the state: any signed-in person (so the team can see that the links are paused).
// Changing it: the Head Manager only.
export async function GET(req: NextRequest) {
  const s = verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (!s) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  return NextResponse.json({ ...readVerifySwitch(), canChange: s.type === 'ceo' }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  const s = verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (!s) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  if (s.type !== 'ceo') return NextResponse.json({ error: 'Only the Head Manager can switch the verification links on or off.' }, { status: 403 });
  let body: { on?: unknown } = {};
  try { body = await req.json(); } catch { /* handled below */ }
  if (typeof body.on !== 'boolean') return NextResponse.json({ error: 'Say on or off.' }, { status: 400 });
  return NextResponse.json({ ...writeVerifySwitch(body.on, 'Head Manager'), canChange: true }, { headers: { 'Cache-Control': 'no-store' } });
}
