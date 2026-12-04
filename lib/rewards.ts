// ---------------------------------------------------------------------------
// Small wins and step bonuses — the little rewards that keep a team moving.
//
//   • SMALL WINS   a short menu of everyday efforts, each with a small amount (Rs 300 for following up every lead on time).
//                  One tap gives it; it is added to that month's salary as "Appreciation" and the employee sees it in their portal.
//   • STEP BONUS   the more cases an employee closes in a month, the bigger the bonus: 3 closings → one amount, 5 → a bigger one,
//                  8 → a strong one. Only the highest step reached is paid (the steps do not add up). Added to the pay run automatically.
//
// The Head Manager edits both lists; they are saved as one small piece of text, like the Brand & Reviews settings.
// ---------------------------------------------------------------------------

export interface SmallWin { id: string; label: string; amount: number; praise: string }
export interface LadderStep { closes: number; amount: number }
export interface RewardSettings { wins: SmallWin[]; ladderOn: boolean; ladder: LadderStep[] }

export const DEFAULT_WINS: SmallWin[] = [
  { id: 'w_follow', label: 'Followed up every lead on time', amount: 300, praise: 'You kept every follow-up on time — that is exactly how clients are won.' },
  { id: 'w_close', label: 'Closed a case', amount: 500, praise: 'Another client signed because of you. Well done!' },
  { id: 'w_review', label: 'Client left a 5-star review', amount: 500, praise: 'A 5-star review for our team — it builds our name. Thank you!' },
  { id: 'w_refer', label: 'A client sent us a new client', amount: 1000, praise: 'Your client trusted us enough to send a friend. That is the best praise there is.' },
  { id: 'w_ontime', label: 'On time every day this week', amount: 300, praise: 'Perfect timing all week — thank you for being reliable.' },
  { id: 'w_docs', label: 'Perfect documents, nothing sent back', amount: 300, praise: 'A clean file with no corrections needed — great care.' },
  { id: 'w_balance', label: 'Collected a full client balance', amount: 500, praise: 'You brought the full balance in. Thank you for the follow-through!' },
  { id: 'w_help', label: 'Stayed late or helped a teammate', amount: 300, praise: 'Thank you for going the extra step for the team.' },
];
export const DEFAULT_LADDER: LadderStep[] = [{ closes: 3, amount: 2000 }, { closes: 5, amount: 5000 }, { closes: 8, amount: 12000 }];
export const DEFAULT_REWARDS: RewardSettings = { wins: DEFAULT_WINS, ladderOn: true, ladder: DEFAULT_LADDER };

const num = (x: unknown) => { const n = Math.round(Number(x)); return Number.isFinite(n) && n > 0 ? n : 0; };

export function parseRewards(raw: string | undefined | null): RewardSettings {
  try {
    const j = JSON.parse(raw || '');
    if (!j || typeof j !== 'object') return DEFAULT_REWARDS;
    const wins: SmallWin[] = Array.isArray(j.wins)
      ? j.wins.filter((w: SmallWin) => w && typeof w.label === 'string' && w.label.trim()).map((w: SmallWin, i: number) => ({ id: String(w.id || `w_${i}`), label: String(w.label).trim(), amount: num(w.amount), praise: String(w.praise || '') }))
      : DEFAULT_WINS;
    const ladder: LadderStep[] = Array.isArray(j.ladder)
      ? j.ladder.map((s: LadderStep) => ({ closes: num(s?.closes), amount: num(s?.amount) })).filter((s: LadderStep) => s.closes > 0 && s.amount > 0).sort((a: LadderStep, b: LadderStep) => a.closes - b.closes)
      : DEFAULT_LADDER;
    return { wins, ladderOn: j.ladderOn !== false, ladder };
  } catch { return DEFAULT_REWARDS; }
}
export const serializeRewards = (r: RewardSettings) => JSON.stringify(r);

export interface LadderResult {
  reached: LadderStep | null;     // the highest step the employee has reached
  next: LadderStep | null;        // the step after it
  toNext: number;                 // closings still needed for it
  amount: number;                 // what is paid for the month (the reached step only)
}
export function ladderFor(s: RewardSettings, closes: number): LadderResult {
  if (!s.ladderOn || !s.ladder.length) return { reached: null, next: null, toNext: 0, amount: 0 };
  const steps = s.ladder.slice().sort((a, b) => a.closes - b.closes);
  const reached = steps.filter(x => closes >= x.closes).pop() || null;
  const next = steps.find(x => closes < x.closes) || null;
  return { reached, next, toNext: next ? next.closes - closes : 0, amount: reached ? reached.amount : 0 };
}

export const STEP_LABEL = 'Target bonus';
export const stepNote = (monthName: string, closes: number, step: LadderStep) => `${closes} case${closes === 1 ? '' : 's'} closed in ${monthName} — reached the ${step.closes}-case step`;
