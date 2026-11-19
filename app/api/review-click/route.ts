import { NextRequest, NextResponse } from 'next/server';
import { runInProject, updateCollectionSync } from '@/lib/store';
import { findCaseProject } from '@/lib/case-verify';

// A client on their public status page opened one of the review links (Google / Facebook / website). Public, so it only
// does one small thing: remember which link was opened on that client's approved file. It cannot read or change anything else.
const CHANNELS = ['google', 'facebook', 'website'];

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const code = typeof body?.code === 'string' ? body.code : '';
  const channel = typeof body?.channel === 'string' ? body.channel : '';
  if (!code || !CHANNELS.includes(channel)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  const project = findCaseProject(code);
  if (!project) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
  runInProject(project, () => updateCollectionSync('cases', cases => cases.map(c => {
    if (c.referenceCode !== code || c.status !== 'Approved') return c;
    const clicks = Array.from(new Set([...(c.reviewClicks || []), channel]));
    return { ...c, reviewClicks: clicks, reviewAskedAt: c.reviewAskedAt || day };
  })));
  return NextResponse.json({ ok: true });
}
