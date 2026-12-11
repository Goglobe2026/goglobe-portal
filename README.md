# GoGlobe Ops — Next.js Edition

A full rebuild of the GoGlobe visa consultancy portal in Next.js, React, and
TypeScript — a modern, standard stack that's easy to hand to future developers.
This replaces the earlier single-HTML-file version.

## What changed from the old version

- **Real server-side sessions.** Login now sets a signed, httpOnly cookie
  instead of embedding an API key in the page itself. That key was a known
  weak point in the old version — this is a genuine security improvement,
  not just a different look.
- **One codebase, one deployment.** The old setup had a separate Express
  backend and a static HTML file. This is now a single Next.js app: pages,
  API routes, and the database layer all live together.
- **Same JSON-file storage approach** as the backend you already deployed —
  proven, simple, no database server to manage. Swappable for Postgres later
  if you outgrow it.

## Every module is here

Dashboard, Leads, Campaigns (budgets and ad spend), Cases (full case file with
color-coded document checklist, discounts, quality check, manager review),
Appointments (booked from the client's file, shown in a calendar), Pricing by country, HR Department
(employee directory, full onboarding form, PIN reset, appreciation/fines,
leave requests), Attendance, Finance (Money, Daily Book, Who Owes Us,
Salaries & Bonuses, Monthly Report — accounts with numbers, each day's money in and out,
the cash count, loans and journal vouchers), Quality Control, Team Messages, the built-in Assistant, and
My Portal (employee self-service).

The sidebar groups every module under small headings (Marketing, Cases &
Clients, HR, Finance), one line per screen. Click a heading for that group's
overview — every screen is always listed, nothing folds away — or use
the ◀ button at the top to shrink the sidebar to an icon strip (remembered on that computer). Every item is a real link: **Ctrl + click**
(Cmd + click on a Mac) or right-click → *Open in new tab* opens that screen in
its own browser tab, so two screens can be worked side by side. Any screen can
also be opened from its address, e.g. `/?tab=commission`.

## v20 — verification links can be switched off

* The public verification links (`/verify/<code>` and the QR codes on group-tour travellers) have a master switch: **Group tours → "Verification links"**
  (also shown next to the QR in the traveller window). It is **OFF until the Head Manager switches it on**. While it is off, anyone who opens a link or
  scans a QR code sees only a plain **"Invalid link"** error (a real HTTP 404, no GoGlobe name, no "contact us") — no name, no tour, no status — and a real code
  looks exactly like a made-up one, so nothing can be tested or collected. This covers every link and QR code issued so far, old and new. The page also asks search engines not to index it. The QR codes themselves do not change, so they work again as soon as the
  switch is turned on. Everybody signed in can see the state; only the Head Manager can change it. Stored in one firm-wide file (`verifyswitch.json`).
* The client case-status link (`/case-status/<code>`) is a separate link and is not affected.


## v19 — the simple version (two doors, one Money page)

* **Two separate sign-in doors.** Visit Visa signs in at the normal address (`/`), Education at `/education`. A door shows only its own
  project — the other project is never named on it, and the team-member name list on a door holds only that project's people
  (`/api/staff-names?project=…`). After signing in **no project name appears anywhere** (no card on the home page, no heading in the menu,
  no badge in the top bar). `/education` always shows the Education door; "Log out" returns to the door you came from.
* **The menu never folds.** Every screen is listed, one per row, under its heading. (An old "folded" setting left in the browser is
  cleared.)
* **Finance → Money is one page for the month** (it replaces *Finance Home* and *Money In & Out*; `?tab=payouts` still opens it):
  the month at the top (**Last month**, **This month**, or any other month), what **came in**, what **went out** and what is **left**;
  **+ Money in**, **+ Money out**, **Paste from WhatsApp**, **Personal withdrawal**; a **Finish {month}** box with five steps
  (accounts set · money in · expenses · salaries · close the month) that tick themselves; then two columns — **Money in** on the left
  (what was received in that month, then *Clients who still owe us* with a **Received** button and a find box) and **Money out** on the right
  (what was paid in that month, then *Still to pay* with a **Pay** button on each line, the salaries as one line per pay day, and
  **+ Embassy / appointment fee paid**); then *Where is our money?* and *Bills & regular payments*. Nothing is folded away. A new entry for
  another month starts on that month's last day; **Edit** / **Remove** work on entries typed in here (client payments, salaries and
  ad spend are changed where they were made). Entries dated before the accounts start stay in the list and the Monthly Report but do not
  change today's balances. Loans, capital and personal withdrawals are real cash, so they are in the *Came in / Went out* totals, but every
  such line is tagged *not income* / *not a cost* and a note says so — the Monthly Report leaves them out.
* **Slot Desk is gone completely.** Its leftover files are replaced by empty stubs so nothing has to be deleted on GitHub.
* Code: `components/modules/Payouts.tsx` (the Money page — the file name is kept so an upload overwrites the old one),
  `components/shell/LoginGate.tsx` (one door), `app/education/page.tsx` (the Education door).

## Family files, closings and payroll (how the numbers work)

- **Family / group file.** In Cases, "+ Add case" has a *Single client* /
  *Family / group file* switch. A family is one case with many applicants,
  one fee, one ledger and one invoice. Add members one by one, or paste a list
  (`Name, Relation, Passport, Age` — one per line). Visa and appointment fees
  are charged per applicant; the consultation fee once per family unless you
  tick the box. Each member can get their own document checklist.
- **Entering older cases.** The case form takes a closing date, money already
  received (with its date) and an optional bonus, so past cases land in the
  right month without editing anything afterwards.
- **Closed by.** Every case has a *Closed by* employee and a *Closing date*.
  That one entry feeds the employee's monthly performance, targets, the
  Monthly Closing report and payroll. A family file counts as one closed case.
  "Closed" means the deal is booked, not that the visa was approved.
- **Case bonus.** On any case you can give a bonus to one or more employees and
  choose the payroll month. It appears as its own "Case bonus" line on the
  payslip and is marked paid when that pay run is paid, so it never repeats.
- **Salaries & Bonuses (Finance).** One place for the whole pay process, with
  tabs: *Pay Run*, *Commission*, *Small Wins & Bonuses*, *Targets & Appraisal*,
  *Advances & Loans*, *Reports*, *Set-up*. Salaries are paid on the **5th of the following month**
  (September salary on 5 October). The Pay Run page shows the countdown and
  whether the run was on time. Joiners and leavers are paid only for the days
  they worked: working days are Monday to Saturday, pro-rated from the
  employee's joining date and last working day, and the "Days paid" figure can
  be adjusted per employee before approval. Commission is calculated on money
  collected in the pay month on the employee's own closed cases, and needs the
  monthly case quota to be met. A client the Head Manager picks by hand in the
  *Commission* tab (tick the clients, the description is written for you) is
  paid exactly the amount set there and is left out of the automatic
  percentage, so nobody is paid twice. It joins that month's draft pay run by
  itself, or the pay run when it is created; a month that is already approved
  or paid is locked, so new items go to the next month.
- **Salary-month accounting.** Salary, commission, bonus and appreciation belong
  to the month the work was done: October's salary paid on 5 November is an
  October cost. Pay that is added but not yet paid already counts in its month
  as "still to pay", so Finance Home and the Monthly Report show the real
  picture straight away. Cash-basis figures (Month-End closing, account
  balances) still follow the day money moved. The **"whole picture" card** on
  Finance Home (and the short version under the Pay Run) shows, for any month:
  money received, salaries, commission and bonuses (paid / still to pay), other
  costs, what was kept, what is in the account today and at month-end, what
  clients of that month still owe, the salary still to be paid out, and what
  the account would hold once both happen.
- **Small wins and step bonuses.** *Small Wins & Bonuses* has a menu of little
  efforts (e.g. "Followed up every lead on time", Rs 300). One tap gives it: it
  is added to that month's salary as *Appreciation*, shows in the employee's
  portal and can be sent as a WhatsApp praise message (the Head Manager presses
  send; nothing is sent automatically). The **step bonus** grows with the files
  closed in a month (default 3 → Rs 2,000, 5 → Rs 5,000, 8 → Rs 12,000; only
  the highest step reached is paid) and is added to the pay run. The menu and
  the steps can be edited. A bonus given from HR → *+ Appreciation* is paid
  with the salary too, not as a separate cash expense.
- **Loans to staff, directors and the Head Manager.** *Advances & Loans* →
  *+ Lend money*. Choose who is borrowing. A staff loan can be taken out of
  each salary (set the monthly instalment): the pay run deducts it, and when
  the salary is paid the loan balance falls and the repayment is written as
  money coming back — never as income or a saving on salary. Every other
  repayment is written with *Payment received* (it lands in the chosen
  account), and *Settle the whole balance* closes the loan. Loans stay out of
  profit.
- **Employees** see only their own targets, case bonuses and issued payslips in
  My Portal. They cannot change them.

## Campaigns: budgets, dollar payments and closing

- **One record per campaign** — name, platform, start date, optional monthly
  budget (in dollars or rupees) and, if it differs, the campaign's name in
  Facebook Ads Manager. Campaign names that arrive with leads from the sheet
  or the website are created automatically as *Running* campaigns, ready for a
  budget.
- **Log every ad payment.** Enter the dollars charged, the rate (PKR per $1) and
  the tax / bank-charge %, and the portal works out the rupee cost
  (`$ × rate + tax`). If you know the exact rupee amount on your bank or card
  statement, type it and it overrides the calculation. Rupee payments can be
  entered directly. Each payment is added to **Accounts as an expense in the
  category "Marketing"** on the date paid, so it flows into Reports and the
  Monthly Closing automatically. Editing or removing a payment keeps Accounts in
  step.
- **Several campaigns at once.** Each has its own budget bar, spend, leads,
  cost per lead and cost per client. The tiles on top show this month's ad
  spend, total budget of the running campaigns and what is left or over.
- **Pause / Close / Re-open.** Closing a campaign records its last day; it stops
  counting in future months' budget, keeps all its history, and disappears from
  the lead form's campaign list. Deleting a campaign never deletes the
  expenses already booked.
- **Monthly Closing** shows an *Advertising by campaign* table (USD and PKR
  including tax, against budget) under the expenses.

## Facebook / Google Sheet lead sync

There are two ways in, both safe to use together:

1. **"Sync from Google Sheet" button** (Leads page). Paste one sheet link per
   line (the normal address-bar link works; the sheet must be shared as
   *Anyone with the link → Viewer*). Choose how far back to bring leads
   (default: last 30 days). Different forms with different columns — for
   example the Schengen sheet and the UK sheet — are understood automatically:
   name, phone (Pakistani numbers are repaired to +92 format), country,
   profession, campaign and the answers to the form questions are kept on the
   lead.
2. **Automatic push** with `scripts/google-sheets-lead-sync.gs` (every 5 min,
   described in its header). It sends each row as it is and the portal does
   the mapping.

A lead already in the portal (same Facebook lead id or same phone number) is
never added twice.

## Saving and sharing safely

Everyone on the team can have the portal open at the same time. Saves are
merged record by record, so one person's change can't wipe out another's, a
lead that arrives from the sheet while someone is editing is kept, and the
screen refreshes itself every few seconds with other people's changes.

## Quality Control and Team Messages

- **Quality Control** — before the manager can approve a file, it needs a
  *passing* quality check: ten standard points (passport, matching names,
  photos, forms, financial proof, ...). Any point not ticked needs a written
  reason and the check is recorded as Failed. Every check is kept with who did
  it and when; the page shows pass rate and files still waiting.
- **Team Messages** — private one-to-one chat between any two people (including
  the Head Manager). The server only ever sends you the messages you sent or
  received, so even an admin cannot read someone else's chat, and no one can
  write a message in another person's name. Employees chat from *My Portal*.

## Daily report on WhatsApp

Every evening the Head Manager receives one WhatsApp message with the whole business: new leads and where they came from, follow-ups due and overdue, cases closed, money in and out, ad spend against budget, who is present / late / absent, and a "needs your attention" list (overdue salaries, month closing due, escalated leads, overdue client balances, missed appointments, over-budget campaigns, files failing quality control).

Open **Daily Report** in the sidebar (Head Manager only). It has four tabs: **Report** (today's report as it will look on WhatsApp, any date, *Send now*), **Settings**, **Setup guide** and **History**.

**Default:** off until you finish the setup and tick *Send the daily report automatically*. Then it is sent at **8:00 PM Pakistan time**, covering that same day. You can change the time, or choose a morning report about the day before.

**How it is sent** — pick one under Settings:

* **Bird (official WhatsApp partner).** The simplest route to the real WhatsApp Business connection. In the Bird dashboard: connect a sender number (*WhatsApp → Numbers*, a Facebook sign-in window), create one *Utility* template named `goglobe_daily_report` (the exact text is on the Setup guide tab, ready to copy), create an API key with only the **WhatsApp** permission at *write* level (*Platform tools → API keys*), and top up the wallet. Then in Settings choose **Bird**, enter the sending number and paste the key. After each send the portal looks the message up in Bird for a few seconds, so an empty wallet or a number that is not on WhatsApp shows up on the page instead of failing silently. The sending number must be different from the number that receives the report.
* **Meta direct (Cloud API).** One-time setup in Meta's developer site (about 30 minutes): create an app with the WhatsApp product, copy the *Phone number ID*, create a permanent token with a System User, and create the same *Utility* template. Paste the ID and token into Settings. Meta bills business-started template messages per message; one a day is small.
* **CallMeBot (free).** A free third-party service, no account or card. Each person who receives the report activates their own number once: from that phone, open callmebot.com → *WhatsApp API*, save the CallMeBot contact shown there, and send it the activation sentence shown there. CallMeBot answers in the same chat with *"API Activated … Your APIKEY is …"* — that number is the key (it exists nowhere else). Paste it next to the number in Settings and press *Send now*. The report then arrives in that WhatsApp (the normal or the Business app) as a message from **CallMeBot's number**, not from your own. The full steps are at the top of the portal's *Setup guide* tab. Its server sees your report text, and it is a one-person service that can be slow or stop, so use Bird or Meta once you rely on the report.

**Where the token or key lives.** Saved on the server disk and never sent to the browser again, not even to the Head Manager (only its last four characters are shown). To keep it out of the portal's data completely, set `BIRD_API_KEY` (Bird) or `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` (Meta) in Render's Environment tab; they then win over anything saved on the page.

**If something fails** (wrong token, number not allowed, template not approved…) the page says why in plain words and tries again every 10 minutes, up to 3 times a day, sending only to the numbers that have not received it yet. A number that already got today's report never gets a second copy. If the server was off at 8 PM, the report goes out as soon as it is back, the same day.

**Render and sleeping.** The sender runs inside the portal and checks the clock every minute. A paid Render service (the portal needs one anyway for its persistent disk) stays awake. If your plan ever lets it sleep, use the *Backup start link* at the bottom of Settings: add it to a free cron website (for example cron-job.org) every 5 minutes. It does nothing unless the report is due.

**Optional settings** (environment variables): `REPORT_TICK_MS` (how often the clock is checked, default 60000), `WHATSAPP_API_BASE`, `BIRD_API_BASE` and `CALLMEBOT_BASE` (only for testing against a stand-in server).

## The Leads page (laid out like the Go Globe sheet)

*Marketing → Leads.* One screen, five tabs, Arial throughout, navy and teal like the Go Globe CRM sheet:

- **Dashboard** – all-leads numbers, a country-by-country table (UK first, marked PRIORITY), new leads per day,
  results per ad form, who is waiting for a first contact and which follow-ups are overdue. Every tile is
  clickable and jumps to the matching list.
- **UK** (opens first) · **Schengen** · **Other countries** · **All leads** – each tab shows only its own leads.
  On *All leads* the UK leads stay on top ("UK first" can be switched off for a pure newest-first list).
- **Latest on top, always.** Newest day first; inside a day the exact arrival time is used when the sheet
  gives one (older leads fall back to the order they were added).
- **New leads are green** (stage *New* and arrived in the last 48 hours) with a NEW tag; once someone
  contacts the lead the colour goes. Overdue follow-ups are tinted red, VIPs gold.
- The list shows the columns of the sheet — client, status (coloured), assigned to, source, city,
  follow-up, action. Occupation, notes, form answers, messages, escalation, visits and tours are one click away
  in the **details** window (click the name or ⋯).
- A Google Sheet link that was pasted in the old "Sync from Google Sheet" box turns into a **Lead Source** by
  itself the next time it syncs (named after the ad form), so it is read automatically from then on and
  shows up on the Lead Sources screen, filed under UK or Schengen.

## Lead sources (one link per campaign and country)

*Marketing → Lead Sources.* Every ad form has its own questions, so each campaign
or country gets its **own source** (a Google Sheet link, or an automatic push
address) with its own column mapping. The answers to that form's questions are
kept on the lead, and the screen shows results per source: leads, how many became
clients, money collected from them, and what is still to collect. A lead already in
the portal (same Facebook lead id or same phone number) is never added twice.
Optional setting: `LEAD_SYNC_TICK_MS` (how often the server's background clock checks
whether a source — and the Meta read and the performance snapshots below — is due,
default 1 minute; each source keeps its own pull interval).

## Ads Manager (Meta / Facebook)

*Marketing → Ads Manager.* Connects to your Meta ad account (read-only) and shows
every campaign with its spend, leads, cost per lead and status, plus the account's
payment state, and reconciles the numbers with the leads that arrived in the portal.
You need the **ad account ID** and an **access token** with the `ads_read` permission
(created by someone who has access to the ad account). Both can be typed on the page
or set in Render's Environment as `META_AD_ACCOUNT_ID` and `META_ADS_TOKEN` (then they
win and are never shown again). The token stays on the server. Optional:
`META_GRAPH_BASE` (testing only).

## Performance Watch (automatic low-performance flags)

*HR → Performance Watch*, also on each staff profile, in *My Portal* (each person sees
only their own) and on the Dashboard. It is **rule-based, not a hidden score** — every
flag says which rule fired and why:

* new leads nobody has touched, follow-ups past their date, contacted leads with no
  next date;
* lateness and absence without leave (approved leave is excluded);
* closing pace against the monthly quota or target, decline against last month, low
  lead-to-client conversion;
* client balances past the promised date on files they closed (for a half-now /
  half-later file only the **overdue part** counts), failed quality checks;
* leads that nobody owns (unassigned, or assigned to someone who left).

Status is *Alert*, *Watch* or *On track*. The Head Manager can change every threshold
under *Change the rules* (one click goes back to the standard rules). A snapshot per
person per day is kept for 120 days to draw the trend, and the daily WhatsApp report
carries a one-line summary. Optional setting: `PERF_SNAPSHOT_GAP_MS` (minimum gap
between automatic snapshots, default 20 minutes).

## Part payments (half now, half later) and the month-end

Many clients pay half now and the rest at the appointment or file collection.

* **Payment plan on the case file.** Choose a preset (*half now, half at the
  appointment*, *half now, half at file collection*, *half now, half at the decision*, *three parts*) or
  make your own: each part has an amount and what makes it fall due — a date you
  type, the client's appointment date (found in Appointments by phone number), the
  day the file opened, or "at collection / decision" (no date until you set one).
* **Which balance a payment settles.** Money received on the file always settles the
  **oldest unpaid part first**; an amount larger than that part carries on into the next. The *Record payment* window shows where the amount will land
  before you save it. Nothing extra is stored per part — it is worked out from the
  payments, so it can never drift out of step.
* **How the month closes.** Money counts in the month it is **actually received**.
  The unpaid rest is not revenue yet: it stays in the Monthly Closing's *Pending
  collections carried forward* list with the next part, its amount and date, and a
  forecast of which month it should arrive. Next month it appears again until paid.
* **Who Owes Us** shows what is overdue, due this week, promised or without a date
  — part by part for plan files, with a forecast by month. The daily report and
  Performance Watch use the same figures.

## Profit & Growth

*Finance → Monthly Report → Profit & growth* — one page per month (Earlier / Later, print as PDF).

* **Net profit** = money actually received in the month minus money actually paid out
  in the month, the same figures as Monthly Closing. Salaries count when paid (the 5th
  of the next month). Embassy fees are shown as money out but are only passed through
  from the client, so an extra line shows what the business *actually earned*
  (money in minus embassy fees) and the margin is worked on that.
* **Kept apart, never inside profit:** what clients still owe (with when it should
  arrive), salaries approved but not paid, referral commission earned but not paid,
  loans, and personal spending.
* **Growth:** leads, files closed, business sold, average file, files per 100 leads,
  money received, advertising spent, cost per lead and per closed file, net profit
  and unpaid balances — against last month and the same month last year, with a
  six-month trend and what is already promised for the coming months against normal
  monthly spending.
* *Worth a look* lists plain rules only: a loss, profit down 20% or more, unpaid
  balances up 20% or more, cost per file up 25% or more, leads down 25% or more, or
  less than 40% of what was sold in the month collected in it.

## Query numbers, case money, group tours and desks (latest update)

* **Query numbers.** Every case gets the next number — GG01, GG02, GG03… — in the
  order it is opened. The server hands them out, so two people adding cases at the same
  moment can never get the same one, and a number never changes once given. Old cases
  without one are numbered in the order they were opened. When a client comes through
  someone you already served, pick that person's query number under *Referred by* in
  the new-case form (the referral-agent field on the case file is still there for
  outside agents).
* **Cases are grouped by month, newest first.** The Cases page opens with the latest
  month on top and, inside each month, the latest case first — each row shows its date
  and query number.
* **Money on a case — one form for a single client or a family.** Enter what the
  client was charged, how much has been *received* and whether that payment covers
  the service fee, the appointment charges or both. The form shows *received* and
  *pending* straight away, and the pending part can follow a payment plan.
  Costs you will pay for the file (embassy fee, courier, anything else) go in the
  *Costs to pay* list: type the amount in PKR or in a foreign currency with the rate,
  and give a date. When that date arrives the cost is posted to Expenses
  automatically (once only — it can never be posted twice). A cost with no date is
  posted when the case is saved.
* **Month book (Cases, bottom of each month).** For the month: how many cases came in,
  how many are still open and how many are closed; for every agent their cases,
  business, sales closed and money collected; and the totals — *billed*, *our
  business* (billed minus appointment charges that pass through), *paid so far* and
  *pending* — and how much of the pending balance carries into the coming months.
  "Closed" means the case is no longer Active.
* **Upcoming Payouts (Finance).** What is going to leave the account — embassy and
  appointment fees still to pay, salaries, case bonuses and referral commission —
  against what clients are expected to pay, by month and, with the *Day* switch,
  for any single day: how much came in that day from today's cases and from earlier
  cases, and how much is still owed at the end of it. An *outlook* table shows each
  month's money in, money out and what is left. Figures marked "estimate" are payroll
  that has not been created yet.
* **Group tours.** A family case can be put on a group tour straight from the new-case
  form (tick *Add to a group tour*) or from the case file, and the whole family joins
  as travellers with their reference codes. *Group Tours → Add from cases* does it the
  other way round. Adding the same case twice never duplicates anyone, and a family
  member added to the case later joins the tour when you add the case again.
  Travellers are shown grouped by family.
* **Desks (specialties).** In *HR* tick the desks a person covers: **UK**, **Europe**
  (Schengen and Türkiye) and **Australia, US & Canada**. Nothing is blocked. The desk
  decides who is *suggested first* when you assign a lead or a case, and the **Auto-assign
  by desk** button on Leads gives every unassigned lead to the right desk's least busy
  person. Someone with no desk ticked is an all-rounder.

## Appointments belong to the client (Cases & Clients → Appointments, and inside every client file)

Slot Desk was removed — it did not help the daily work. Appointments now work the way the office works:

* **Book from the client's file.** Open the file → *Appointments* → **+ Book an appointment**. The name and phone are taken from the
  file (nobody types them again). Say what it is for, where (visa centre / portal), and either *the date is booked* or *not yet — waiting
  for a date*. Optionally open a WhatsApp message to the client (you tap Send).
* **It appears in Appointments by itself**, in the calendar and in the list (*Booked*, *Waiting for a date*, *Done*, *Missed*), with a
  **Client file →** button back to the file. Leads get the same through *Schedule visit* (shown as *Lead profile*).
* **Or book from the Appointments page** with **+ Book for a client** (or by clicking a day): pick the file or lead, then the same form.
* **Older appointments** that were typed in by hand are matched to a file by phone number, then name. If none matches they show
  *Not linked to a client file* — press it to link one.
* A *waiting for a date* appointment is **not** used as a date for part-payments; a booked one is.
* Old Slot Desk data (`slot*.json`) is not deleted, only unused. The staff flag "Slot Desk only" is no longer shown anywhere.

## The visa journey and brand building (Cases & Clients → Visa Follow-ups, Marketing → Brand & Reviews)

What happens after the passport goes to the embassy — and after the visa is approved.

* **The day counter starts by itself.** Mark the client's *Embassy appointment* or *Visa centre appointment* **Completed** (in Appointments, or
  inside the client's file) and the file gets a "passport submitted" day and moves to **Submitted**. A free consultation, document collection
  or a missed appointment does not start it. If the passport was handed in some other way, the file's **Visa journey** panel has a
  "Start the day counter" button with a date.
* **Follow-up alerts.** While the visa is pending, every **7 days** the file shows as *Follow up now* — in **Visa Follow-ups**, as a red
  number on that menu item, in *Needs you today* on the home page, and in the consultant's own **My Portal → My visas at the embassy**.
  Press **Log follow-up**, write what you heard ("called the visa centre — in process"), and the next one is due 7 days later. A file
  that passes its expected waiting time is also marked *Taking longer than expected*.
* **Waiting time per country is a rough starting figure** (Canada 30 days, UK 21, Schengen 15, UAE 7 …). It is not official — change
  *Expected decision in … days* on the file ("Change dates") when the embassy or visa centre tells you something different.
* **Visa approved / refused.** The Visa journey panel has **🎉 Visa approved** and **Visa refused** buttons: the file moves to *Decision*, the
  decision day is kept, and an approved file turns into the **review and referral** panel.
* **Review request.** One tap sends the client a WhatsApp message (congratulations, your Google / Facebook / website review links, their
  private status-page link, and a request to send friends and family — "mention your number GG12"). The portal opens WhatsApp with the text
  ready; a person presses Send. **Nothing is sent to a client automatically** — fully automatic WhatsApp messages need a WhatsApp Business
  template approved by Meta, which is a separate setup.
* **The client's own status page** (`/case-status/<code>`) shows an "Alhamdulillah — your visa is approved" banner and the review buttons
  once the file is *Approved*. Opening a link is noted on the file ("Opened the link"). The review itself is written on Google / Facebook,
  so the portal cannot see it — press **Posted** once you have seen it. Review links are shown to **every** approved client, whatever
  rating they give (Google and Facebook do not allow asking only happy customers).
* **Brand & Reviews** (Head Manager): visas approved and the approval rate, who still has to be asked, who was asked / opened the link /
  posted, the private ratings clients gave, the clients who sent new clients (counted from "Referred by" on the new file), a monthly
  goal bar (reviews, success stories, referrals — you set the targets) and a six-point brand checklist. The review links and targets are
  saved here; only the Head Manager can change them, everyone signed in can read them.
* **Projects.** All of this is per project — Education has its own links, its own files and its own follow-ups. The public feedback form and
  the review-link tracking find the client's project from the reference code.

## Projects — every project is its own workspace (home page and left menu)

The firm runs projects, and **each project keeps its own data, completely apart**: leads, client files, appointments, staff, attendance,
accounts, loans, pricing, targets — every list. Choosing a project shows that project's data and tabs and nothing else.

* **Visit Visa Consultancy** is the existing business. Everything that was in the portal before projects belongs to it, exactly where it
  already was (the original data folder) — nothing was moved or copied.
* **Education Consultancy** (Study Visa Consultancy) is a **new, empty workspace**: `<data folder>/projects/education/`. It has the same
  tabs, all empty, and its home page shows four first steps (add the team · set the prices · open the accounts · start taking enquiries).
* **Signing in (v19).** Each project has its own door: Visit Visa at `/`, Education at `/education`. The Head Manager enters the PIN on the
  first screen of the door; a **team member** presses *Team member? Sign in with your name*, picks their name (only that door's people are
  listed) and enters their PIN. A door never names the other project.
* **Inside a project you only see that project** — and no project name is shown at all after sign-in. To open the other project,
  **Log out** and use the other door (the Head Manager PIN is the same for both).
* **Teams.** Each project has its own team (HR Department). A team member signs in from their project's door and works **only** in their project; they cannot switch.
* **What is shared:** only the Head Manager PIN (one PIN opens every project), the logo/brand, and public links (a client's case-status
  link or QR code is looked up in every project). The website lead form (`/api/leads`) adds leads to **Visit Visa Consultancy**.
* **Technical:** the project is written into the signed sign-in cookie, so a browser cannot change it by hand; the server then reads and
  writes only that project's folder for the whole request (`lib/store.ts` + `lib/projectScope.ts`), even when two people work in
  different projects at the same moment. Adding a third project later is one line in `lib/store.ts` and `lib/projects.ts`.
* **Not per project yet:** the automatic WhatsApp daily report (it runs for Visit Visa Consultancy), and moving a person or a client file
  from one project to another (do it by adding them again in the other project).

## Sales Coach (Marketing → Sales Coach, and inside every Sales agent's portal)

* **What to do next.** Each agent sees their own leads sorted by what needs doing first:
  new leads nobody has contacted, escalations, overdue follow-ups, interested clients
  who have gone quiet. Every item has the reason, the steps, a ready WhatsApp message
  and *+1 / +3 / +7 days*, which records the contact and sets the next follow-up date.
* **Steps, not just a list.** *Follow-up steps* (six steps, day by day), *Convert a lead*
  (seven steps, plus what to say when the client says the fee is high, "I will think",
  another agent is cheaper, wants a guarantee, was refused before…), *Marketing routine*
  (daily habits and a Monday–Saturday plan) and *Posts*.
* **Posts.** A new ready-to-post text every day in English or Roman Urdu with the
  agent's name and number: consultation offer, document checklist, myth-busting,
  visa tip, referral request, client story. You can edit it, copy it or share it on
  WhatsApp. You can send the post of the day to every sales agent — it appears in
  their portal as an announcement.
* **Ask the coach.** The *Ask the coach* tab is the built-in assistant (see the next section) — the same
  conversation as the round button in the corner of every screen.

## The built-in assistant (round button on every screen, Ctrl/⌘ + K)

It needs **no AI service and no key**. It runs inside the portal and answers from three things:
your live portal data, the company's own sales and process guide, and a visa knowledge base
for the 12 countries you work with.

* **Head Manager:** "What needs my attention today?", "How much have we received this month?",
  "Who owes us money?", "What do we have to pay out?", "Who is my top agent?", "Finance in one minute",
  a lead or case by name / GG number / phone, appointments, complaints, requests, group tours.
  Answers carry buttons that open the right screen.
* **Employees:** "What should I do today?", which leads need a follow-up, "The client says the fee is
  too high", a first message for a UK lead, document lists, how to record a payment — with a
  ready WhatsApp message to copy or send. An employee only ever sees their own leads and numbers;
  firm-wide money is for the Head Manager.
* It understands English and Roman Urdu, remembers the country / lead / case you were just talking
  about ("and the refusals?"), and can answer *shorter*, *in Roman Urdu*, *in English*, or with *more detail*.
* It says so when it does not understand instead of guessing, never promises visa approval, and refuses
  to help with fake or edited documents.
* It is rules- and knowledge-based, not a general AI model, so it cannot answer questions outside
  these topics. If you ever get an AI key it can be added behind the same chat window without changing
  how the portal looks.

## A different look for every module, and a Finance you can read

> *Older notes — since v19, Finance Home and Money In & Out are one page, **Money** (see the v19 section above).*

* Every module has its own colour, banner and icon (set in `lib/moduleTheme.ts`), so you always know
  where you are. The shared building blocks are in `components/ui/Kit.tsx`.
* **Finance has five places in the left menu** (no second row of tabs): *Finance Home · Daily Book · Who Owes Us · Money Going
  Out · Monthly Report*. **Finance Home** starts with *What do you want to do?* — big buttons for money came in, money went out,
  move money, loan, personal withdrawal, who owes us, account balances and close the month. The usual rhythm: every day write the
  money in the Daily Book → remind clients who owe → on the 1st close last month in Monthly Report.
  *Daily Book* has four views (Today's book · Accounts & statements · Loans · Reports & set-up); *Monthly Report* has two
  (Profit & growth · Close the month). Everything is built from four plain numbers:
  **Received** (cash that arrived) − **Spent** (cash that left) = **What we kept**, and next to them
  **Clients still owe** (not counted until it is paid). Finance Home explains the month in plain
  sentences and lists what needs your attention.
* **Finance made simple (v14).** The eight buttons on Finance Home are big icon buttons with short names (Money in · Money out ·
  Move money · Loans · Personal · Who owes us · Account balances · Close the month), followed by a three-step rhythm. In the
  *Money in / Money out* form the most common things are **one-tap buttons** (rent, salary, utilities, internet, tea, mess & meals,
  fuel, generator fuel & gas, marketing, subscriptions & software, embassy fees, other); the full drop-down is still there.
  Account numbers (1001, 1101 …) stay in set-up and in the CSV export, but are no longer shown on the cards or in the drop-downs.
  *Money In & Out* (formerly Money Going Out) now starts with what still has to be paid; the sales/“our business” cards moved into a closed section at the
  bottom (*How much business we did*). *Monthly Report* shows six growth measures (the rest under “Show all measures”), and the
  month-by-month table and the “How are these numbers worked out?” text open on demand — printing a report still includes them.
  New expense categories live in `EXPENSE_GROUPS` and the quick buttons in `QUICK_EXPENSES` (`lib/dailybook.ts`).

## Bills & dues, Paste from WhatsApp and paying from the list (Finance → Money, Daily Book)

> *This page is now the Money page (v19); everything below still applies to it.*

One plain page for money (it replaces “Money Going Out”). From the top:

- **Where is our money?** — every Daily Book account and what it holds today, the total, and what was taken out for the
  household this month. Under it, one line says *from which date the balances count* (an account’s opening date) and how many
  older entries are therefore not in them. Entries nobody gave an account to fall into the default (Cash) account —
  the page counts them and a button puts all of them into the right account in one click.
- **A clean start — 5 steps** — accounts on with today’s balances → last month closed → last month’s pay run approved → bills added →
  daily expenses pasted. Each step is ticked by itself and has a button to the right screen.
- **Money coming in** — what clients still owe, by the date they are expected to pay (late, this month, later, no date).
- **Money going out** — bills, embassy / appointment fees, referral commissions, salaries and bonuses not paid yet, each in its
  month. **Pay** (bills, referral commission) and **Paid today** (appointment fee) open one small window: date, amount, the account
  it is paid from (with the balance after), then the expense is written in the Daily Book with a PV number. Salary and bonus lines open
  the Pay Run. A part payment keeps the rest due.
- **Bills & regular payments** — rent, electricity, internet, ad vendors, suppliers: title, who gets it, amount, due date, one time /
  weekly / monthly / yearly. Late and due-soon bills are flagged here, on Finance Home and in the list of money to pay. Paying a
  repeating bill moves it to its next date (31 → 28 → 31 does not drift). A bill paid on 10 December is a December cost; only salary,
  commission and bonus go back to the month they were earned in.
- **Paste from WhatsApp** (Daily Book) — paste the day’s messages from the expense group (or plain lines such as “Chai 500”). Every line
  with an amount becomes an entry to check: category guessed from English and Roman Urdu words, amount, date from the chat, and a
  **Household** tick (ghar, ration, bachon ki fees, dawai… are ticked by themselves) that sends it to Personal expenses instead of business costs.
  Totals, money-in lines and amounts already in the books are left out or unticked. Nothing is saved until Save.

New collection: `bills` (Head Manager only). Files: `lib/bills.ts`, `lib/chatPaste.ts`, `components/modules/{Payouts,BillsCard,PayDialog,ChatPasteModal}.tsx`.

### v18 — record the money from the same page

- **Received** (Money coming in) — a button on every client line. It opens the same small window as Pay, turned round: date received,
  amount, the account it went **into** (with the balance after, going up), an “Applies to” choice when the client owes more than one
  fee (consultation / visa service / appointment), and a note. Saving writes the same entry the client file writes — an Income entry
  (Case payment / Appointment fee / Consultation fee) with an RV number and the account — and raises the client’s “paid” figure, so the
  balance, the plan, the monthly report and the lists on this page all follow. More than the client owes is refused. “Where client money
  goes” is respected: the first visa-fee payment suggests the advance account, the next ones the balance account, with the reason shown;
  an account chosen by hand always wins.
- **+ Embassy / appointment fee paid** (Money going out) — for a fee paid for a client that was never planned on the file. Choose the
  client (search by name, phone or file number); a fee already planned on that file is offered first (“Pay this one”). Otherwise say what it
  was for (appointment, embassy, courier, translation…) and the amount, then date and account in the Pay window. One save writes the
  Expense (PV number, account) **and** the payout on the client file, already marked paid, so it counts in the file’s costs and is never
  posted twice.

Files: `lib/receive.ts`, `lib/outlayPay.ts`, `components/modules/ClientFeeModal.tsx`; `PayDialog` gained a “money in” mode.

## The Daily Book (Finance → Daily Book)

The old "Books & Banks" page was a list of entries with bank balances typed in by hand. Nothing said *which
account* a payment went into, so cash and bank could not be kept apart and a day could not be checked. It is now
the **Daily Book**, in the same place (the Finance step and the sidebar entry keep their old id, `accounts`).

**Accounts have numbers.** Cash in hand `1001`, Bank `1101`, Mobile wallet `1201`, Savings / reserve `1301` (the
first digits tell the kind; you can change any number). Each account has an opening balance on a start day.
Entries before that day are not counted in that account. The first time you open the page it offers the accounts you
already have, with their typed-in balance as the opening, plus a Cash and a Savings account if they are missing.

**Every entry says which account it used.** Money in, money out and **Move money** (cash → bank, bank → savings…;
a move is neither income nor expense, so it never changes profit). Entries carry a voucher number (`RV-0001` money
in, `PV-0001` money out, `TV-0001` moves). Entries made on other screens (a client payment, payroll, embassy fees,
ads) get their number, in date order, the first time the Daily Book is opened; they are changed where they were
made, but their account can be changed on the row. An entry with no account falls to Cash in hand and is flagged
until you pick one (or confirm all of them in one click). The *Record payment* form on a client's file and *Pay all
staff* in Payroll now have a "Received into / Paid from" box.

**Each day has an opening and a closing balance for every account**, worked out from the entries (nothing is typed
twice): opening + money in − money out ± moves = closing. Go back or forward one day, print the day, copy a WhatsApp
summary, export the month as CSV.

**Money clients will pay later is its own account, `3001 Client balances (to come)`.** It is not money in hand and
is shown with a dashed border beside the real accounts: opening, new files charged, paid in, closing. It is worked
out from the same file balances as *Who owes us*; on the day a client pays, the payment goes into the account chosen
on the payment form. Set money aside for later with *Move money → Savings*.

**Where client money goes (Daily Book → Accounts & statements).** A client's first payment on the visa fee is the
*advance* — money the business can use for salaries and bills. Everything the client pays after that is the *balance*,
and goes to savings. Pick the two accounts once and press *Switch on*. Consultation and appointment fees count as
advance money; an invoice's "Mark advance paid / balance paid" counts as advance / balance. It applies to payments
received from the day it is switched on, also to payments staff record (staff never see the accounts — the rule places
them), and an account chosen by hand on a payment or a row always wins. Placed entries show "auto · Advance money /
Balance (later) money" on their row. Changing or switching off the rule first writes the account onto everything the old
rule had placed, so it only affects money received from then on and never moves a past balance. Data: `bankaccounts`
gained `takes` ('advance' | 'later') and `takesFrom`. Money that clients still owe stays in `3001`, outside all of this.

**Loans (Daily Book → Loans).** Money we lent (someone owes us) and money we borrowed (we owe it back). Add a loan with
its amount, date, and optionally the monthly instalment and the first due date; tick "also write it in the Daily Book" to
make the money leave / enter an account on that day. Each payment is recorded with a date and an account: it is kept on
the loan (history, "take back" if it was a mistake) and written in the Daily Book as an RV / PV entry, so the account
balance moves the day the money moves. The next due date and "N days late" are worked out from the amount repaid, so a
taken-back payment corrects them. Loan entries are locked in the Daily Book (change them on the Loans tab) and are
**financing, not income or cost**: `isFinancing()` in `lib/finance.ts` keeps them out of profit, the Daily Report and the
Reports/Dashboard income figures, while Month-End adds them back as their own lines so the expected balance still matches
the bank. Data: `loans` gained `instalment`, `firstDue`, `account`, `startTxId`, `payments`; `transactions` gained `loanId`.

**Personal withdrawals.** Money the Head Manager takes from a company account for personal use (it is not paid back, so it
is not a loan). Record it in Daily Book → "+ Money out" with the category "Personal withdrawal" (who took it, and the kind:
personal draw, family expense, personal travel, other), or in Daily Book → Reports & set-up → Personal expenses with an account chosen.
`lib/personal.ts` writes both together: a Daily Book entry (PV voucher, `personalId`) so the account balance, the day's
Money-out list, the account statements and every monthly opening / closing balance move on that day, and the Personal
expenses record. Deleting the personal expense removes the Daily Book entry too. The category is part of
`FINANCING_OUT` in `lib/finance.ts`, so it never counts as a business cost, and Month-End shows "Personal withdrawals" as
its own line. Data: `personalexpenses` gained `account`, `txId`; `transactions` gained `personalId`.

**Close the day.** Count the drawer; the book says what should be there. A shortage or excess is shown; if an
entry for that day is added, changed or removed after closing, the page says the book changed after closing.
Reopen removes the closing.

**Accounts & statements** lists every account with its number, opening balance and balance today, and gives the
statement of any account for any month (opening, each line with the balance after it, closing) as CSV or print.

Other screens now read the same balances: Finance Home ("In bank & cash"), Monthly Report → Close the month ("the Daily Book shows…"),
Loans, targets & reports, and the Assistant. An old account that was never switched on keeps its typed-in balance.
Data: `bankaccounts` gained `kind`, `code`, `opening`, `openingDate`; `transactions` gained `account` and `voucher`;
new lists `transfers` and `dayclosings` (Head Manager only, like the other money lists). The numbers are in
`lib/dailybook.ts`; tests are `unit_dailybook.js` and `test_dailybook.js`.

## Running it locally

```bash
npm install
npm run seed      # populates starter data — safe to run once
cp .env.example .env.local
# edit .env.local: set a real SESSION_SECRET
npm run build
npm start
```

Default Head Manager PIN after seeding: **9999** — change it immediately from
Reports & Finance → Head Manager PIN. Starter employee PINs are 1001–1008.

## Deploying it live

This runs as a normal Node.js web service — deploy it exactly like the
backend you already set up (Render, Railway, or similar):

1. Push this folder to a GitHub repository.
2. Create a new Web Service, connect the repo.
3. Build command: `npm install && npm run build`
   Start command: `npm start`
4. Environment variables:
   - `SESSION_SECRET` — a long random string (e.g. generate one with
     `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
     This signs login sessions — treat it like a password, and never reuse
     the placeholder value from `.env.example`.
5. **Attach a persistent disk mounted at `/data`** (or wherever your platform
   places the app's working directory + `/data`) — same reasoning as before:
   free-tier ephemeral filesystems will silently lose your leads, cases, and
   everything else on every restart.
6. After the first deploy, run `npm run seed` once via your host's console/shell
   feature (most platforms offer a "Shell" or "Console" tab) to populate
   starter data. Skip this if you'd rather start completely empty.
7. Visit your service URL — you should land on the sign-in screen.

## Putting a login link on your website

Same as before — add this anywhere in your site's navigation:

```html
<a href="https://your-service-url.onrender.com/">Staff Login</a>
```

## Connecting your website's contact form

Point your form's submit handler at `POST /api/leads` on this same service —
see the earlier backend's README for the exact fetch snippet; the endpoint
signature is identical (`name`, `phone`, `destination`, `visaType`, `message`).

## Connecting your Facebook lead sheet (Google Sheets)

If your Facebook ad leads land in a Google Sheet, `scripts/google-sheets-lead-sync.gs`
pushes every new row into the portal automatically — no manual copying, no
missed follow-ups. Full setup instructions are at the top of that file. Short
version, once per sheet:

1. Open the Google Sheet → Extensions → Apps Script.
2. Paste in the contents of `scripts/google-sheets-lead-sync.gs`.
3. Set `PORTAL_URL` to your real address (ending in `/api/leads`). If the leads
   are not on the first tab, set `TAB_GID` (the number after `gid=` in the
   address bar) — e.g. `754438` for the UK sheet.
4. Run the `createTrigger` function once and authorize it (normal — it is your
   own script talking to your own portal).
5. Done. Every 5 minutes new rows are sent, and a "Portal Status" column shows
   "Synced ...", "Skipped — no phone" or "Failed ..." beside each row.

The script sends the row as it is; the portal does the mapping, so Schengen,
UK or any new Facebook form works without changing columns. Campaign names are
matched to (or create) campaigns on the Campaigns page, which feeds the
cost-per-lead numbers. Every new lead also gets an automatic "follow up today"
reminder under Leads → Follow-ups due.

## Honest limitations, carried over from before

- PINs are a convenience gate for a trusted small team, not a public account
  system with password recovery, 2FA, etc.
- Data lives in JSON files, not a full relational database — fine at your
  current scale, a contained migration if you outgrow it.
- No live bank feed — balances in Reports & Finance are entered manually.
- WhatsApp messages still open with one tap to send, not fully automatic —
  that still needs the WhatsApp Business API / BSP connection discussed
  separately.
