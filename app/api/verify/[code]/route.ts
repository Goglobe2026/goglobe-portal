import { NextRequest, NextResponse } from 'next/server';
import { getVerificationData } from '@/lib/verify';
import { verifyLinksOn } from '@/lib/verifySwitch';

export const dynamic = 'force-dynamic';

// Public on purpose — anyone with a reference code or QR scan can check a
// booking is real. The shared helper already strips anything sensitive
// (no phone, passport number, CNIC, or address) before it gets here.
// BUT only while the Head Manager has the verification links switched on (lib/verifySwitch.ts). While they are off, EVERY code — real or made
// up — gets exactly the answer of a wrong link (404, {found:false}), and nothing is looked up at all.
export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  if (!verifyLinksOn()) {
    return NextResponse.json({ found: false }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  const { code } = await params;
  const data = getVerificationData(code);
  if (!data) return NextResponse.json({ found: false }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  return NextResponse.json({ found: true, ...data }, { headers: { 'Cache-Control': 'no-store' } });
}
