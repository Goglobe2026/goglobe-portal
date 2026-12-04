'use client';
import { useMemo, useState } from 'react';
import { useAppData } from '@/lib/AppDataContext';
import { money, today } from '@/lib/constants';
import { accountLabel, balanceEnd, defaultAccount, movements, r2, trackedAccounts } from '@/lib/dailybook';
import type { PayInput } from '@/lib/bills';
import { Modal, ModalTitle, ModalFoot, Field } from '@/components/ui/Primitives';
import { Callout } from '@/components/ui/Kit';
import { useToast } from '@/components/ui/Toast';

// One small window for every “Pay” in the portal: a bill, a referral commission, an embassy / appointment fee.
// It asks the three things that matter — when, how much, from which account — shows what the account will hold
// afterwards, and hands the answer back. Whoever opened it writes the entry.

export interface PayRequest {
  title: string;                         // “Pay Office rent”
  facts: [string, string][];             // short lines shown on top: who gets it, what it is for
  amount: number;                        // what is due
  account?: string;                      // the account it is normally paid from
  allowPartial?: boolean;                // “part payment — the rest stays due”
  note?: string;
  confirmLabel?: string;
  // Money coming IN (a client paid us) uses the same window: “Received on”, “Received into”, and the account goes up, not down.
  direction?: 'in' | 'out';
  choice?: { label: string; options: { value: string; label: string }[]; value: string };   // “Applies to” — which fee the money is for
  // The account the portal suggests for the date and choice currently on screen (“Where client money goes”), with a short reason.
  accountFor?: (date: string, choice: string) => { id?: string; hint?: string };
}

const KEY = 'gl_last_pay_account';
const remembered = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
const remember = (id: string) => { try { localStorage.setItem(KEY, id); } catch { /* private window */ } };

export function PayDialog({ req, onConfirm, onClose }: { req: PayRequest | null; onConfirm: (p: PayInput) => string | null; onClose: () => void }) {
  return (
    <Modal open={!!req} onClose={onClose}>
      {req && <PayForm req={req} onConfirm={onConfirm} onClose={onClose} />}
    </Modal>
  );
}

function PayForm({ req, onConfirm, onClose }: { req: PayRequest; onConfirm: (p: PayInput) => string | null; onClose: () => void }) {
  const { bankAccounts, transactions, transfers } = useAppData();
  const toast = useToast();
  const todayStr = today();
  const tracked = useMemo(() => trackedAccounts(bankAccounts), [bankAccounts]);
  const pick = (id?: string) => (id && tracked.some(a => a.id === id) ? id : '');
  const [date, setDate] = useState(todayStr);
  const [amount, setAmount] = useState<number>(req.amount);
  const incoming = req.direction === 'in';
  const [choice, setChoice] = useState(req.choice?.value || '');
  const [picked, setPicked] = useState<string | null>(null);   // null = follow what the portal suggests; '' = the person chose “Choose…”
  const suggested = req.accountFor?.(date || todayStr, choice);
  const account = picked !== null ? picked : (pick(suggested?.id) || pick(req.account) || pick(remembered()) || defaultAccount(bankAccounts)?.id || '');
  const setAccount = (id: string) => setPicked(id);
  const [note, setNote] = useState(req.note || '');
  const [partial, setPartial] = useState(false);
  const moves = useMemo(() => movements(bankAccounts, transactions, transfers), [bankAccounts, transactions, transfers]);
  const acc = bankAccounts.find(a => a.id === account);
  const sign = incoming ? 1 : -1;
  const after = acc && tracked.some(a => a.id === acc.id) ? r2(balanceEnd(acc, date || todayStr, moves) + sign * (Number(amount) || 0)) : null;
  const less = Number(amount) > 0 && Number(amount) < req.amount;

  function confirm() {
    if (tracked.length && !account) { toast(incoming ? 'Choose the account the money went into' : 'Choose the account the money is paid from'); return; }
    const err = onConfirm({ date, amount: Number(amount), account, note, partial: req.allowPartial && less ? partial : false, ...(req.choice ? { choice } : {}) });
    if (err) { toast(err); return; }
    if (account) remember(account);
    onClose();
  }

  return (
    <>
      <ModalTitle>{req.title}</ModalTitle>
      <div className="rounded-xl p-3 mb-3 text-[13.5px]" style={{ background: '#F4F7F6', border: '1px solid var(--line)' }} data-testid="pay-facts">
        {req.facts.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><span className="text-[var(--muted)]">{k}</span><b className="text-right">{v}</b></div>)}
        <div className="flex justify-between gap-3 mt-1 pt-1" style={{ borderTop: '1px solid var(--line)' }}><span className="text-[var(--muted)]">{incoming ? 'Expected' : 'Due'}</span><b data-testid="pay-due">{money(req.amount)}</b></div>
      </div>
      {req.choice && (
        <Field label={req.choice.label}>
          <select value={choice} onChange={e => setChoice(e.target.value)} data-testid="pay-choice">
            {req.choice.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label={incoming ? 'Received on' : 'Paid on'}><input type="date" value={date} max={todayStr} onChange={e => setDate(e.target.value)} data-testid="pay-date" /></Field>
        <Field label={incoming ? 'Amount received (PKR)' : 'Amount paid (PKR)'}><input type="number" min={0} value={amount || ''} onChange={e => setAmount(Number(e.target.value))} data-testid="pay-amount" autoFocus /></Field>
      </div>
      {tracked.length > 0 && (
        <Field label={incoming ? 'Received into which account?' : 'Paid from which account?'}>
          <select value={account} onChange={e => setAccount(e.target.value)} data-testid="pay-account">
            <option value="">Choose…</option>
            {tracked.map(a => <option key={a.id} value={a.id}>{accountLabel(a)} — {money(balanceEnd(a, date || todayStr, moves))}</option>)}
          </select>
          {suggested?.hint && picked === null && <div className="text-[11.5px] mt-1" style={{ color: 'var(--green, #0B6E4F)' }} data-testid="pay-hint">{suggested.hint}</div>}
        </Field>
      )}
      {!incoming && after !== null && after < 0 && Number(amount) > 0 && (
        <div className="mb-3"><Callout tone="warn" title="This account does not have enough">
          <span className="text-[13px]" data-testid="pay-low">After this payment {acc ? accountLabel(acc) : 'the account'} would show <b>{money(after)}</b>. Choose another account, or move money into it first.</span>
        </Callout></div>
      )}
      {after !== null && (incoming || after >= 0) && <div className="text-[12.5px] text-[var(--muted)] mb-3" data-testid="pay-after">After this, {acc ? accountLabel(acc) : 'the account'} will hold {money(after)}.</div>}
      {req.allowPartial && less && (
        <label className="flex items-center gap-2 text-[13px] mb-3" style={{ margin: 0 }}>
          <input type="checkbox" checked={partial} onChange={e => setPartial(e.target.checked)} data-testid="pay-part" style={{ width: 'auto' }} />
          <span>This is a <b>part payment</b> — the other {money(req.amount - Number(amount))} stays due</span>
        </label>
      )}
      <Field label="Note (optional)"><input value={note} onChange={e => setNote(e.target.value)} placeholder={incoming ? 'e.g. second instalment, paid by bank transfer' : 'e.g. paid by cheque, bill no. 4471'} data-testid="pay-note" /></Field>
      <ModalFoot>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={confirm} data-testid="pay-confirm">{req.confirmLabel || (incoming ? 'Received — save it' : 'Paid — save it')}</button>
      </ModalFoot>
    </>
  );
}
