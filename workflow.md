Below is the full walkthrough. Each step says who to sign in as, what to click, and what you should see. It runs one employee, **Rohan Gupta (Executive)**, through the whole year with his manager **Neha Joshi**, starting from an empty cycle. It takes about 15 minutes.

## Before you start
1. Run `start-demo.ps1` (in `c:\appraisal_tool`). It loads the client's sample data and starts the app.
2. Open **http://localhost:8765**.
3. To sign in, either pick a person from the **User** list with password **demo**, or use the quick buttons below the form: **CEO**, **CHRO + HR**, **Manager** (Neha Joshi), **Executive** (Rohan Gupta) and **Board**.
4. Use **Sign out** (top right) between steps.

---

## Step 1: HR opens goal setting
**Sign in as: CHRO + HR (Priya Nair)**
1. Click the **HR console** tab.
2. At the bottom, click **Start a blank cycle**, then **Continue**. All three stage cards now say "Not opened".
3. On the **Goal setting** card, click **Open and message everyone**, then **Continue**.
4. You'll see: *"Goal setting opened. 23 emails sent."* The Stage 1 strip at the top turns green.
5. **Who's where** shows everyone at "Not started".

## Step 2: Employee sets goals
**Sign in as: Executive (Rohan Gupta)**
1. **My dashboard** opens with a **"Your next step"** card: *"Goal setting is open. Time to start."* The **My goals** tab has an amber dot and the stage strip says **Your turn**.
   The envelope icon shows **1 unread**. **Inbox** has the message "Goal setting for FY 2025-26 is open" with the rules.
2. Click **Set my goals** on the card (or the **My goals** tab), then **Add goal**:
   - Goal 1: *Drive business growth*, weight **60**
   - KRA 1: *Achieve the individual sales target*
   - KPI: **K01 Gross revenue**. The targets fill in from the AOP (280 / 600). Change them to Rohan's own targets, **6** and **13**.
3. Click **Add goal** again:
   - Goal 2: *Grow patient volumes*, weight **30** (deliberately wrong)
   - KRA: *Convert inpatient admissions*, KPI **K06 Inpatient admissions**, targets **900** and **1900**
4. The weight meter says **"90% of 100% · 10% left to allocate"**. Click **Submit to Neha Joshi** in the bar at the bottom. A dialog says **"A few things are missing"**, with *"Goal weights add up to exactly 100% · 90%"* unticked, and there is no Submit button. Click **Back to my goals**.
5. Change Goal 2's weight to **40**. The meter turns to **"Weights add up to 100%"** and the bottom bar shows **6 of 6 checks done**.
6. Click **Submit to Neha Joshi**, then **Submit** in the dialog. The status becomes **Pending approval** and the amber dot disappears.

## Step 3: Manager reviews the goals
**Sign in as: Manager (Neha Joshi)**
1. **My dashboard** shows *"1 submission waiting for your approval"* with **Review now**, and the **My team** tab shows a badge **1**. Under "Waiting for your approval": *Rohan Gupta – Goal setting*. Click **Review**.
   (In the team table, the **Waiting for me** filter and the search box narrow the list; clicking any row opens that person.)
2. The goal table shows both goals, KRAs, KPIs, targets and KPI weights.
3. *Optional, to show the send-back:* type "Raise sales target to 7", then click **Request discussion**.
   - Sign in as Rohan. **My goals** shows a yellow banner with Neha's comment. Change the H1 target to 7 and resubmit.
   - Sign in as Neha again.
4. Click **Approve**. Rohan's goal status becomes **Approved** and he gets an inbox message.

## Step 4: HR opens the half-year review
**Sign in as: CHRO + HR**, then **HR console**. On the **Half-year review** card, click **Open and message everyone**, then **Continue**.
(The annual review can't be opened before the half-year; the button stays disabled.)

## Step 5: Employee completes the half-year review
**Sign in as: Executive (Rohan)**, then the **Half-year review** tab.
1. **KPI actuals:** enter **7** for revenue and **950** for admissions. The achievement fills in live: 117% and 106%. The weighted achievement shows **112%**, with the line *"Band 100–125%, performance rating 4 of 5"*.
2. **Potential questionnaire.** For each of the 5 cards:
   - choose a question (a question already used is greyed out)
   - write an example and testimonial (a counter under the box shows the length; at least 20 characters)
   - click the **4** button for the self rating (hover any number to see its meaning, for example "Exceeds expectations")
   - keep the weight at **20%**
   - on question 1, click **Attach evidence** and add any PDF

   Each finished card turns green and shows **Complete**. The bar at the bottom shows the **live score** and how many checks are done.
3. The questionnaire ends with *"Weights 100% · Weighted self rating 4 of 5"*. Click **Submit to Neha Joshi**. A dialog summarises the score, rating and potential with every check ticked. Click **Submit**.

## Step 6: Manager approves the half-year review
**Sign in as: Manager (Neha)**, **My team**, then **Review** next to *Rohan Gupta – Half-year review*.
1. Check the actuals. The **KPI owner reported** column shows the CEO's figure for the same KPI. Where the targets are the same, a difference is flagged ⚠ in amber.
2. Click the evidence file to open it.
3. Click **3** in question 1's **Manager rating** buttons. "Manager-agreed rating" updates live (3, 4, 4, 4, 4 → **4**).
4. Click **Approve**.

## Step 7: Annual review (repeat steps 4–6)
1. **HR** opens the **Annual review** the same way.
2. **Rohan** opens **Annual review**. The half-year columns are greyed and locked. He enters full-year actuals **14** (revenue) and **2000** (admissions), giving **107%** and rating **4**, then fills in the questionnaire again and submits.
3. **Neha** reviews, sets manager ratings and **approves**.

## Step 8: Employee sees the result
**Sign in as: Rohan**, then **My dashboard**.
- The **"Your next step"** card now says *"You’re up to date"* (or *"All done for this cycle"*).
- In **Inbox**, switch to **Unread** or click **Mark all as read**.
- Choose **Half-year** or **Annual** to switch the "Where you stand" strip, which shows **You** against the department (BDV) and **Hospital** averages.
- *"Weighted achievement 107%, which is performance rating 4 of 5"*, a bar per goal, and the full activity history.

## Step 9: CEO and CHRO see the outcome
**Sign in as: CEO (Dr. Arjun Mehta)**
1. **Talent grid & rewards:** Rohan is in box **4-4 "Emerging Leader"**. That gives a 12% increment (₹0.66 L on a ₹5.5 L CTC) and a bonus of 5.5 × 8% × 1.07 = **₹0.47 L**. Click his initials for the summary.
2. **Organisation:** department averages, heatmap, AOP tracker, cycle progress, and **Scorecard (Excel)** to download everything.

## Step 10: HR tools
**Sign in as: CHRO + HR**
1. **HR console**, then **Send reminder to N** on any open stage. Everyone not yet approved gets a reminder.
2. **Rules & setup:** change an increment % (for example Emerging Leader 12 → 14), then **Save rules**. Go back to the Talent page as CEO and Rohan's increment has changed. **Change history** shows who changed what.

## Step 10b: A new employee joins (no shared passwords)
**Sign in as: CHRO + HR (Priya Nair)**, then the **People** tab.
1. Click **Add employee**: name *Asha Thomas*, ID *E024*, email *asha.thomas@sunrise.demo*, designation *Staff Nurse*, department *Nursing Services*, level *L1*, reporting manager *E017 Lata Fernandes*, CTC *4.2*. Click **Add and create invite**.
2. A dialog shows a **one-time invite link** (valid 72 hours). Click **Copy**. In real use HR sends it by email or WhatsApp; once email is connected it's sent automatically. The People list shows Asha as **Invited**.
3. Sign out and paste the link into the browser. Asha sees *"Welcome, Asha Thomas"*. Try a weak password such as *asha12345*: the rules turn red and the button stays disabled. Use **Wardround2026** and click **Activate my account**.
4. She's signed in straight away and the welcome pop-up appears. Her dashboard says *"Goal setting is open. Time to start."* (in the sample data all stages are already open) and shows she reports to Lata Fernandes. Lata got a *"Asha Thomas joined your team"* message.
5. Open the same link again: *"This link can't be used"*.
6. Other things to show:
   - The **key icon** in the header changes the password and signs out other devices.
   - **Forgot password?** on the sign-in page sends HR a request.
   - On **People**, HR can create a **Reset link**, **Edit** someone's manager, or **Deactivate** a leaver, which signs them out immediately.

## Step 11: Show the full hospital
In a blank cycle only Rohan has data, so the Organisation and Talent views look empty. To finish the demo, go to **HR console**, click **Reload sample data**, then **Continue**. All 23 employees from the client's Excel reappear, and the grid, heatmap and totals now match their spreadsheet (₹202.07 L increment, ₹403.45 L bonus).
- **Board** (sign in as Board): the CEO's annual review is waiting. Open it and approve.
- **Neha** has nothing pending in the sample data, but sign in as **CBO (manager) – Anita Desai**: Sneha Iyer's annual review is waiting there, with the NPS mismatch already flagged.

---

## Who approves whom (reporting hierarchy)

Every employee submits to their **reporting manager**, and only that person can approve or request a discussion. The CEO submits to the **Board**. HR does not approve; HR opens the stages and sends reminders.

```
Board of Directors ............................ approves the CEO
└─ E001 Dr. Arjun Mehta, CEO (L9) ............. approves 4 · sees Organisation + Talent & rewards
   ├─ E002 Priya Nair, CHRO (L8) .............. approves 1 · HR console + Rules & setup (can edit) + Organisation + Talent
   │  └─ E020 Ritu Sharma, Sr Mgr Talent & Rewards (L5) ... approves 1 · HR console (view-only rules)
   │     └─ E021 Ajay Thomas, Sr Exec HR Ops (L2) ........ HR console (view-only rules)
   ├─ E003 Rahul Kapoor, CFO (L8) ............. approves 1
   │  └─ E011 Meera Kulkarni, GM Finance (L6) ... approves 1
   │     └─ E012 Amit Verma, Mgr Accounts (L4) ... approves 2
   │        ├─ E013 Pooja Reddy, Sr Exec Billing (L2)
   │        └─ E014 Farhan Sheikh, Exec Revenue Cycle (L1)
   ├─ E004 Dr. Sameer Rao, CMO (L8) ........... approves 2
   │  ├─ E015 Dr. Kavita Menon, GM Clinical Ops (L6) ... approves 2
   │  │  ├─ E016 Dr. Nikhil Bose, Sr Mgr Medical Quality (L5)
   │  │  └─ E019 Suresh Yadav, Mgr Hospital Ops (L4) .... approves 2
   │  │     ├─ E022 Swati Patil, Exec Pharmacy Stores (L1)
   │  │     └─ E023 Imran Qureshi, Asst Mgr IT & EMR (L3)
   │  └─ E017 Lata Fernandes, Nursing Superintendent (L4) ... approves 1
   │     └─ E018 Divya Pillai, Asst Nursing Superintendent (L3)
   └─ E005 Anita Desai, CBO (L7) .............. approves 2
      ├─ E006 Vikram Shah, GM Business Dev (L6) ... approves 2
      │  ├─ E007 Neha Joshi, Sr Mgr Corporate Sales (L5) ... approves 1
      │  │  └─ E010 Rohan Gupta, Exec Patient Acquisition (L1)
      │  └─ E008 Karan Malhotra, Mgr TPA Desk (L4)
      └─ E009 Sneha Iyer, Asst Mgr Marketing (L3)
```

**What one submission does:** when Rohan clicks *Submit*, his sheet becomes *Pending approval* and **Neha Joshi** (only) gets an inbox message and an approval badge. When Neha approves or requests a discussion, **Rohan** gets the message. Skip-level managers (Vikram, Anita, the CEO) can *view* Rohan's sheet in their team table but cannot decide on it.

---

**Shorter version (about 5 minutes):** skip steps 1–7 and stay on the sample data. In it, Rohan's annual review is still a **Draft**, so sign in as Rohan, complete his annual review and submit. Neha then approves it, and you go straight to steps 8–10.