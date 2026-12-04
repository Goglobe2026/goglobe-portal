'use client';
import { useEffect, useState } from 'react';
import { useAppData } from '@/lib/AppDataContext';
import { useToast } from '@/components/ui/Toast';
import { LOGO_FULL } from '@/lib/logo';
import { patternImage } from '@/lib/moduleTheme';
import { projectById } from '@/lib/projects';
import { Icon } from '@/components/ui/icons';

type Step = 'welcome' | 'staff';

// Good morning / afternoon / evening, by Pakistan time.
function greetingAt(d: Date) {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Karachi' }).format(d)) % 24;
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

// Sign-in. Each project has its OWN door — Visit Visa at "/" and Education at "/education" — so nothing about the other project is ever shown here
// or anywhere after signing in. One screen: greeting, the Head Manager PIN, and a side door for team members (name + PIN).
export function LoginGate({ door = 'visit' }: { door?: string }) {
  const { setSession } = useAppData();
  const toast = useToast();
  const [step, setStep] = useState<Step>('welcome');
  const project = projectById(door).id;
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState<Date | null>(null);
  const [team, setTeam] = useState<{ id: string; name: string; role: string; project?: string }[]>([]);
  const [staffId, setStaffId] = useState('');
  useEffect(() => { setNow(new Date()); }, []);

  // The staff list fills the dropdown, but a signed-out visitor must not be able to pull staff data in bulk — so this
  // uses a small, public, name-only endpoint instead of the authenticated /api/data/team route.
  async function loadStaffNames() {
    if (team.length) return;
    try {
      const res = await fetch(`/api/staff-names?project=${project}`);
      const list: { id: string; name: string; role: string; project?: string }[] = await res.json();
      setTeam(list);
      const mine = list.filter(t => (t.project || 'visit') === project);
      if (mine.length) setStaffId(mine[0].id);
    } catch {
      toast('Could not load staff list');
    }
  }

  function staffEntrance() { setPin(''); setStep('staff'); loadStaffNames(); }
  function back() { setPin(''); setStep('welcome'); }

  async function login() {
    if (busy) return;
    const body = step === 'staff' ? { mode: 'employee', staffId, pin } : { mode: 'ceo', pin, project };
    setBusy(true);
    try {
      const res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) { toast(res.status === 429 ? ((await res.json().catch(() => ({}))).error || 'Too many tries') : 'Incorrect PIN'); setBusy(false); return; }
      const json = await res.json();
      setSession(json.session);
      window.location.reload();
    } catch { toast('Could not sign in — check the connection'); setBusy(false); }
  }

  const chosen = projectById(project);
  const greeting = now ? greetingAt(now) : 'Welcome';
  const dateText = now ? now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Karachi' }) : '';
  const people = team.filter(t => (t.project || 'visit') === project);
  const primary: React.CSSProperties = { padding: '13px 16px', fontSize: 15, borderRadius: 14, background: 'linear-gradient(135deg,#1B3358,#14213D)' };

  return (
    <div className="min-h-screen grid grid-cols-1 md:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <div className="relative overflow-hidden max-md:hidden flex flex-col justify-between p-12 text-white" style={{ background: 'linear-gradient(150deg,#0E1B36 0%,#17305B 55%,#0B6E4F 140%)' }}>
        <div style={{ position: 'absolute', inset: 0, backgroundImage: patternImage('rings'), opacity: .9 }} />
        <div style={{ position: 'absolute', right: -120, top: -140, width: 460, height: 460, borderRadius: '50%', background: 'radial-gradient(circle, rgba(201,146,46,.45), transparent 65%)' }} />
        <div className="relative">
          <img src={LOGO_FULL} alt="GoGlobe Consultants" style={{ width: 250, maxWidth: '80%', height: 'auto', filter: 'drop-shadow(0 8px 24px rgba(0,0,0,.35))' }} />
        </div>
        <div className="relative max-w-[460px]">
          <h1 className="font-display text-[40px] font-semibold leading-[1.1] m-0">Every lead, every file, every rupee — in one calm place.</h1>
          <div className="mt-6 flex flex-col gap-3.5 text-[14.5px]" style={{ color: '#CFDCF3' }}>
            {[['Never lose a lead', 'Follow-ups and reminders tell each agent what to do next.'], ['Know where every case stands', 'From first consultation to the embassy decision.'], ['See the money clearly', 'What came in, what is owed, what we kept.']].map(([a, b]) => (
              <div key={a} className="flex gap-3 items-start">
                <span className="mt-0.5 w-6 h-6 rounded-full flex items-center justify-center flex-none text-[12px]" style={{ background: 'rgba(255,255,255,.14)', border: '1px solid rgba(255,255,255,.25)' }}>✓</span>
                <span><b className="text-white">{a}.</b> {b}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="relative text-[12.5px]" style={{ color: '#9FB3D6' }}>Guiding Journeys, Building Trust.</div>
      </div>


      <div className="flex items-center justify-center p-6" style={{ background: 'linear-gradient(180deg,#F6F9FD,#EAF0F8)' }}>
        <div className="w-full" style={{ maxWidth: 480 }}>
          <div className="md:hidden text-center mb-5"><img src={LOGO_FULL} alt="GoGlobe Consultants" style={{ width: 220, maxWidth: '80%', height: 'auto', margin: '0 auto' }} /></div>

          {step === 'welcome' && (
            <div data-testid="login-welcome">
              <div className="mb-6">
                <div className="text-[12px] font-bold uppercase tracking-[.14em] text-[var(--muted)]" data-testid="login-date">{dateText}</div>
                <h2 className="font-display text-[38px] font-semibold leading-[1.05] m-0 mt-1" data-testid="login-greeting">{greeting}</h2>
                <div className="text-[15px] text-[var(--muted)] mt-1.5">Welcome to GoGlobe Ops.</div>
              </div>
              <div className="card w-full" style={{ padding: 28, borderRadius: 24, boxShadow: '0 30px 60px -30px rgba(20,33,61,.35)' }} data-testid="login-pin-step">
                <div className="flex items-center gap-3 mb-4">
                  <span className="w-11 h-11 rounded-xl flex items-center justify-center flex-none" style={{ background: `color-mix(in srgb, ${chosen.tone} 12%, white)`, color: chosen.tone }}><Icon id={chosen.id === 'visit' ? 'visa' : 'education'} size={22} /></span>
                  <div>
                    <div className="text-[11.5px] font-bold uppercase tracking-[.12em]" style={{ color: chosen.tone }}>Head Manager sign-in</div>
                    <div className="font-display text-[22px] font-semibold leading-tight" data-testid="login-chosen" data-project={chosen.id}>{chosen.name}</div>
                  </div>
                </div>
                <div className="mb-4 text-left">
                  <label>Head Manager PIN</label>
                  <input type="password" maxLength={8} value={pin} autoFocus onChange={e => setPin(e.target.value)} data-testid="login-pin"
                    onKeyDown={e => e.key === 'Enter' && login()} placeholder="Enter PIN" style={{ padding: '12px 14px', fontSize: 15 }} />
                </div>
                <button className="btn btn-primary w-full" style={primary} onClick={login} disabled={busy} data-testid="login-go">{busy ? 'Opening…' : 'Open'}</button>
              </div>
              <div className="mt-5">
                <button onClick={staffEntrance} data-testid="login-staff" className="btn w-full" style={{ padding: '12px 16px', borderRadius: 14, justifyContent: 'center' }}>
                  Team member? Sign in with your name →
                </button>
              </div>
            </div>
          )}

          {step === 'staff' && (
            <div className="card w-full" style={{ padding: 28, borderRadius: 24, boxShadow: '0 30px 60px -30px rgba(20,33,61,.35)' }} data-testid="login-staff-step">
              <button onClick={back} className="text-[13px] font-semibold mb-4" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)', padding: 0 }} data-testid="login-back">← Back</button>
              <div className="font-display text-[22px] font-semibold mb-1">{greeting}! Team sign-in</div>
              <div className="text-[13px] text-[var(--muted)] mb-5">You&apos;ll only see your own attendance, cases and earnings.</div>
              <div className="mb-3 text-left">
                <label>Your name</label>
                <select value={staffId} onChange={e => setStaffId(e.target.value)} data-testid="login-staff-name" style={{ padding: '12px 14px', fontSize: 14.5 }}>
                  {people.map(t => <option key={t.id} value={t.id}>{t.name} — {t.role}</option>)}
                </select>
              </div>
              <div className="mb-4 text-left">
                <label>PIN</label>
                <input type="password" maxLength={6} value={pin} onChange={e => setPin(e.target.value)} data-testid="login-pin"
                  onKeyDown={e => e.key === 'Enter' && login()} placeholder="Your PIN" style={{ padding: '12px 14px', fontSize: 15 }} />
              </div>
              <button className="btn btn-primary w-full" style={primary} onClick={login} disabled={busy} data-testid="login-go">{busy ? 'Opening…' : 'Enter my portal'}</button>
              <div className="text-[11.5px] text-[var(--faint)] mt-4 text-left leading-relaxed">PINs are set and reset by the Head Manager. Ask your manager if you don&apos;t know yours.</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
