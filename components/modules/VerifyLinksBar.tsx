'use client';
import { useCallback, useEffect, useState } from 'react';
import { useToast } from '@/components/ui/Toast';

// The on/off switch of the public verification links (QR codes and /verify/<code> pages) — see lib/verifySwitch.ts.
// Everybody signed in can SEE whether the links are active; only the Head Manager can switch them.
type State = { on: boolean; at: string; canChange: boolean } | null;

export function useVerifyLinks() {
  const [st, setSt] = useState<State>(null);
  const load = useCallback(async () => {
    try { const r = await fetch('/api/verify-switch', { cache: 'no-store' }); if (r.ok) setSt(await r.json()); } catch { /* shown as unknown */ }
  }, []);
  useEffect(() => { load(); }, [load]);
  return { st, reload: load };
}

export function VerifyLinksBar({ compact = false }: { compact?: boolean }) {
  const { st, reload } = useVerifyLinks();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!st) return null;

  async function set(on: boolean) {
    if (on && !confirm('Switch the verification links ON?\n\nAnyone with a link or a QR code will be able to see the registration again.')) return;
    setBusy(true);
    try {
      const r = await fetch('/api/verify-switch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on }) });
      if (r.ok) { toast(on ? 'Verification links are ON' : 'Verification links are OFF'); await reload(); }
      else toast((await r.json().catch(() => ({}))).error || 'Could not change it');
    } finally { setBusy(false); }
  }

  const paused = !st.on;
  const colour = paused ? '#8a5a12' : '#1e6b4d';
  const bg = paused ? '#FFF8EC' : '#EAF6F0';
  const line = paused ? '#EBD9B4' : '#BFE3D2';
  return (
    <div data-testid="verify-bar" data-on={st.on ? '1' : '0'} className="rounded-xl flex items-center gap-3 flex-wrap"
      style={{ background: bg, border: `1px solid ${line}`, padding: compact ? '8px 12px' : '10px 14px', marginBottom: compact ? 10 : 14 }}>
      <div style={{ flex: '1 1 260px', fontSize: compact ? 12 : 13, color: colour, lineHeight: 1.5 }}>
        <b>{paused ? 'Verification links are OFF' : 'Verification links are ON'}</b>
        {compact
          ? (paused ? ' — every link and QR shows “Invalid link”.' : ' — the link and QR work.')
          : paused
          ? ' — every link and QR code issued so far (old and new) only shows a plain “Invalid link” error, as if the link were wrong. Nothing about the traveller, the tour or GoGlobe is shown. The QR codes themselves do not change, so they work again the moment the Head Manager switches the links on.'
          : ' — anyone with a link or a QR code can see that registration (name, tour, status and the group’s masked names).'}
      </div>
      {st.canChange
        ? <button className={paused ? 'btn btn-sm btn-primary' : 'btn btn-sm'} disabled={busy} onClick={() => set(paused)} data-testid="verify-toggle">{paused ? 'Switch links ON' : 'Switch links OFF'}</button>
        : <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>Only the Head Manager can change this.</span>}
    </div>
  );
}
