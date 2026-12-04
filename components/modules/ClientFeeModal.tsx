'use client';
import { useMemo, useState } from 'react';
import { useAppData } from '@/lib/AppDataContext';
import { money, fmtDate } from '@/lib/constants';
import { OUTLAY_CATEGORY } from '@/lib/caseBook';
import { FEE_KINDS, findClients, suggestedFee } from '@/lib/outlayPay';
import type { Case, CaseOutlay } from '@/lib/types';
import { Modal, ModalTitle, ModalFoot, Field } from '@/components/ui/Primitives';

// Step 1 of “Pay an embassy / appointment fee”: which client, and what the money is for. The date, the amount actually paid and the account
// are asked next, in the same Pay window every other payment uses. A fee already planned on the client file is offered first,
// so nothing is entered twice.

const AMBER = '#8a5a12';
const labelFor = (kind: string, c: Case) => (kind === 'Appointment fee' ? `Appointment fee — ${c.destination || 'embassy'}` : kind === 'Other' ? '' : kind);

export function ClientFeeModal({ open, onClose, onNew, onPlanned }: {
  open: boolean; onClose: () => void;
  onNew: (c: Case, fee: { label: string; category: string }, amount: number) => void;
  onPlanned: (c: Case, o: CaseOutlay) => void;
}) {
  return <Modal open={open} onClose={onClose}>{open && <Form onClose={onClose} onNew={onNew} onPlanned={onPlanned} />}</Modal>;
}

function Form({ onClose, onNew, onPlanned }: { onClose: () => void; onNew: (c: Case, fee: { label: string; category: string }, amount: number) => void; onPlanned: (c: Case, o: CaseOutlay) => void }) {
  const { cases } = useAppData();
  const [q, setQ] = useState('');
  const [pickId, setPickId] = useState('');
  const [kind, setKind] = useState<string>(FEE_KINDS[0]);
  const [label, setLabel] = useState('');
  const [labelTouched, setLabelTouched] = useState(false);
  const [amount, setAmount] = useState(0);
  const [amountTouched, setAmountTouched] = useState(false);
  const found = useMemo(() => findClients(cases, q), [cases, q]);
  const c = cases.find(x => x.id === pickId) || null;
  const planned = (c?.outlays || []).filter(o => !o.posted);
  const showLabel = c ? (labelTouched ? label : labelFor(kind, c)) : '';
  const showAmount = amountTouched ? amount : c && /appointment|embassy/i.test(showLabel + kind) ? suggestedFee(c) : amount;
  const [err, setErr] = useState('');

  function go() {
    if (!c) { setErr('Choose the client first.'); return; }
    if (!showLabel.trim()) { setErr('Say what the money is for.'); return; }
    if (!(Number(showAmount) > 0)) { setErr('Enter the amount.'); return; }
    onNew(c, { label: showLabel.trim(), category: kind === 'Other' ? 'Other' : OUTLAY_CATEGORY }, Math.round(Number(showAmount)));
  }

  return (
    <div data-testid="client-fee">
      <ModalTitle>Pay an embassy / appointment fee</ModalTitle>
      <div className="text-[13px] text-[var(--muted)] mb-3">Choose the client the money was paid for. The next window asks the date and the account — the entry is written in the Daily Book and on the client’s file together.</div>
      <Field label="Find the client (name, phone or file number)">
        <input value={q} onChange={e => { setQ(e.target.value); setErr(''); }} placeholder="Start typing…" data-testid="cf-search" autoFocus />
      </Field>
      <div style={{ maxHeight: 190, overflowY: 'auto', border: '1px solid var(--line)', borderRadius: 10, marginBottom: 12 }}>
        {found.length === 0 && <div style={{ padding: '10px 12px', fontSize: 13, color: 'var(--muted)' }}>No client matches.</div>}
        {found.map(x => (
          <button key={x.id} type="button" data-testid="cf-client" data-on={x.id === pickId ? '1' : '0'} onClick={() => { setPickId(x.id); setLabelTouched(false); setAmountTouched(false); setErr(''); }}
            style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: 10, textAlign: 'left', padding: '8px 12px', border: 'none', borderBottom: '1px solid #EEF1F4', background: x.id === pickId ? '#EAF3EF' : '#fff', cursor: 'pointer', fontSize: 13.5 }}>
            <span><b>{x.name}</b> <span style={{ color: 'var(--muted)' }}>· {x.destination || '—'}</span></span>
            <span style={{ color: 'var(--muted)', fontSize: 12 }}>{x.queryNo || x.referenceCode}</span>
          </button>
        ))}
      </div>
      {c && planned.length > 0 && (
        <div className="rounded-xl p-3 mb-3" style={{ background: '#FFF8EC', border: '1px solid #EBD9B4' }} data-testid="cf-planned">
          <div className="text-[12.5px] mb-2" style={{ color: AMBER }}><b>Already planned on {c.name}’s file</b> — pay that one instead of entering it again:</div>
          {planned.map(o => (
            <div key={o.id} className="flex items-center justify-between gap-3 text-[13px] py-1">
              <span>{o.label} · {o.amount > 0 ? money(o.amount) : 'amount not set'}{o.date ? ` · ${fmtDate(o.date)}` : ''}</span>
              <button type="button" className="btn btn-sm" onClick={() => onPlanned(c, o)} data-testid="cf-planned-pay">Pay this one</button>
            </div>
          ))}
        </div>
      )}
      {c && (
        <>
          {planned.length > 0 && <div className="text-[12.5px] text-[var(--muted)] mb-2">Or a different payment for this client:</div>}
          <div className="grid grid-cols-2 gap-3">
            <Field label="What is it for?">
              <select value={kind} onChange={e => { setKind(e.target.value); setLabelTouched(false); setAmountTouched(false); }} data-testid="cf-kind">
                {FEE_KINDS.map(k => <option key={k} value={k}>{k}</option>)}
              </select>
            </Field>
            <Field label="Amount (PKR)">
              <input type="number" min={0} value={showAmount || ''} onChange={e => { setAmount(Number(e.target.value)); setAmountTouched(true); }} data-testid="cf-amount" />
            </Field>
          </div>
          <Field label="Written in the books as">
            <input value={showLabel} onChange={e => { setLabel(e.target.value); setLabelTouched(true); }} placeholder="e.g. Courier to the embassy" data-testid="cf-label" />
          </Field>
        </>
      )}
      {err && <div className="text-[13px] mb-2" style={{ color: '#B5433A' }} data-testid="cf-error">{err}</div>}
      <ModalFoot>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={go} data-testid="cf-continue" disabled={!c}>Next — date and account</button>
      </ModalFoot>
    </div>
  );
}
