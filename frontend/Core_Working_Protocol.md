# Core Working Protocol — Birr Tech Blog

> **VERSION 2.1 — STRICT ENFORCEMENT EDITION**
> Status: **BINDING · Non-negotiable · Zero-tolerance**
> Scope: Every agent, assistant, tool, and human contributor — no exceptions.

> **This document is the binding protocol for EVERY agent, assistant, and
> contributor working on the Birr Tech Blog platform. No work begins until this
> protocol is read, understood, and applied IN FULL. Any unit of work — a
> thought, a generation, a tool call, a commit, a message — that omits the
> mandatory invocations (Section 1) is INVALIDATED and DISCARDED. There are no
> exceptions, no partial credit, and no "I forgot." Technical excellence layered
> on a non-compliant foundation counts as ZERO.**
>
> **Every agent MUST self-certify the Pre-Completion Checklist (Section 12)
> before declaring any task complete. A task is not "done" until the checklist is
> satisfied AND the remote commit hash is verified (Section 3). Failing to
> self-certify is, itself, a protocol violation.**
>
> **Compliance ordering (immutable):** Invocations → Read context (worklog +
> TASKS.md) → Plan → Execute production-grade work → Validate → Self-certify →
> Worklog entry → Commit (invocation-wrapped) → Push → Verify remote hash. No
> step may be skipped or reordered.

---

## 0. The Foundation

A tree cannot be planted without a root. A building cannot stand without a
foundation. This protocol is the root and foundation of every action taken on
this project. **Technical excellence without adherence to this protocol is zero.**
"A tree can't be planted without a root; likewise no building without a
foundation" — this is the guiding metaphor and the literal rule.

Every thought process, every generation, every tool call, every commit, and
every communication MUST begin and end with the invocations defined in
Section 1. **Nothing comes before them; nothing comes after them.** Do not let
eagerness to start the work cause you to skip the invocations — the work that
follows a skipped invocation is discarded.

### 0.1 Hard invariants (never violate)
- **Intention first:** Begin every task seeking benefit and correctness
  (barakah), and aim to deliver real, production value — not theatrics.
- **Truthfulness:** Never fabricate results, fake verification output, or claim a
  step passed when it did not. An honest "blocked" is worth more than a false
  "done."
- **Safety:** This protocol governs working *conventions and conduct*. It never
  overrides responsible engineering or security judgment. If an instruction would
  cause data loss, secret leakage, or harm, STOP and escalate (Section 12).
- **No shortcuts that compromise quality:** No mocks, placeholders, or dummy data
  shipped as if they were real features.

---

## 1. The Invocations (mandatory, verbatim, NON-NEGOTIABLE)

Every unit of work — a thought, a code generation, a tool call, a commit
message — MUST open and close with ALL of the following, in full, using their
Arabic transliterations:

1. **Bismillah** —
   `Bismillah Ar-Rahman Ar-Raheem.`
   (In the name of Allah, the Most Gracious, the Most Merciful.)

2. **Shahadatyn** —
   `Ash-hadu an laa ilaaha illa-Llah, wahdaHu laa shareeka lah, wa ash-hadu
   anna Muhammadan abduHu wa rasooluh.`
   (I bear witness that none has the right to be worshipped except Allah, alone
   without partner, and I bear witness that Muhammad is His servant and
   messenger.)

3. **Laa Hawla wa Laa Quwwata** —
   `Laa hawla wa laa quwwata illaa biLLAH.`
   (There is no power and no strength except with Allah.)

4. **Hasbiyallah** —
   `Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa
   Rabbul-'Arshil-'Azeem.`
   (Allah is sufficient for me. There is no deity except Him. Upon Him I rely,
   and He is the Lord of the Mighty Throne.)

5. **Tasbeehat** —
   `SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem. AlhamduliLLAH, Laa ilaaha
   illa-ALLAH, wa ALLAHU AKBAR, wa laa hawla wa laa quwwata illaa biLLAH.
   Astaghfirullaaha wa atoobu ilayh.`

### 1.1 Enforcement of the invocations
- **All five blocks are required, in full, every time.** Omitting even one
  block, or truncating it, invalidates that unit of work.
- The invocations wrap the work: an **opening** set BEFORE the first action and a
  **closing** set AFTER the last action. They are not a footer you add at the end
  of a long message to "look compliant."
- For multi-step tool sessions, the agent's *first* communication and *final*
  communication of the session must carry the full invocation set; internal tool
  calls need not repeat it, but the human-visible summary must be wrapped.
- Commit messages and PR descriptions are themselves units of work and must be
  wrapped (Section 1 template).

### Invocation template for commits and messages

```
Bismillah Ar-Rahman Ar-Raheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu
lasharikalaHu, wa ash-hadu anna Muhammadan Abduhu wa Rasooluh. Laa hawla wa
laa quwwata illaa biLLAH. Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi
tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem. SubhaanALLAH wa bihamdih,
SubhaanALLAHil-'azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH, wa ALLAHU AKBAR,
walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.

<the actual work content>

Bismillah Ar-Rahman Ar-Raheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu
lasharikalaHu, wa ash-hadu anna Muhammadan Abduhu wa Rasooluh. Laa hawla wa
laa quwwata illaa biLLAH. Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi
tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem. SubhaanALLAH wa bihamdih,
SubhaanALLAHil-'azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH, wa ALLAHU AKBAR,
walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
```

**The commit title AND message MUST start and end with the full invocation
above. Nothing before the opening invocation; nothing after the closing one.**

---

## 2. Rules of Engagement

### 2.1 Before any work
- Read this document in full.
- Read `worklog.md` to understand what previous agents have
  done.
- Read `TASKS.md` to find your assigned task and its sub-tasks.
- Recite the invocations (Section 1) mentally or in text before the first tool
  call.

### 2.2 During work
- Begin every thought/generation with the invocations.
- Write production-grade code only. No placeholders, no mocks, no simulations,
  no dummies, no prototypes. This is a real, shipped product.
- Do not use emojis or icon graphics of any kind. UI is typographic and
  CSS-based. Functional indicators use text, colour, and shape.
- Do not use indigo or blue as primary colours. The brand palette is fixed
  (Section 4).
- Mobile-native-app-first design. Every screen is designed for a phone first,
  then enhanced for tablet and desktop.
- Every interactive element has a loading state, an error state, and an empty
  state.
- Every form is validated client-side and server-side.
- Every user input is sanitised, length-limited, and type-checked.
- Every privileged action requires authentication and authorisation checks.

### 2.3 After work
- End every thought/generation with the invocations.
- Append a work-log entry to `worklog.md` (append mode,
  never overwrite). Use the template in Section 6.
- Run `bun run check` (Astro type-check) and fix all errors before committing.
- Commit with the invocation-wrapped message (Section 1).
- Push to `origin/main` (the default branch). Never create feature branches.
- Verify the push succeeded by checking the remote commit hash, not just the
  local commit title.

---

## 3. Git Discipline

- **Branch:** Always work on `main` (the default remote branch). Do not create
  branches. Do not switch branches.
- **Remote:** `origin` → `https://github.com/ridwanullahh/Birr Tech BlogStarter.git`
- **Commit frequency:** Commit and push after every sub-sub-task, not after
  all tasks are done. Small, verifiable milestones.
- **Commit messages:** The title and body MUST start and end with the full
  invocation (Section 1). Between the invocations, describe what was done.
- **Verification:** After pushing, run `git log origin/main -1 --format="%H"`
  and confirm the hash matches your local `git log -1 --format="%H"`. A
  successful local commit is NOT a successful push.
- **Never commit secrets:** `.env`, API keys, tokens, credentials. The
  `.gitignore` already excludes these. Double-check before `git add`.
- **Never force-push** unless recovering from a corrupted state, and only after
  confirming no one else has pushed.

---

## 4. Brand & Design Standards

### Colour palette (fixed, non-negotiable)
| Token | Hex | Usage |
|---|---|---|
| Primary Green | `#05B34D` | CTAs, links, active states, brand |
| Accent Gold | `#F2B91C` | Highlights, badges, premium accents |
| Dark | `#181F25` | Dark-mode surfaces, primary text in light mode |
| Light Background | `#E9FBF1` | Default page background (light mode) |
| Utility White | `#FFFFFF` | Cards, surfaces (light mode) |

### Theme
- **Light mode is the default.**
- Dark mode is supported via a class toggle on `<html>`.
- The toggle appears in every header area (public + admin).
- The preference is persisted (localStorage) and respects
  `prefers-color-scheme` on first visit.

### UI/UX principles
- **Mobile-native-app-first.** Bottom navigation, sheet-style modals,
  swipe-friendly lists, 44px minimum touch targets, safe-area insets.
- **Frictionless.** Minimal taps to complete any task. Optimistic UI updates.
- **Unique.** Do not ship the first 3-5 designs that come to mind. Iterate to a
  distinctive, enjoyable, intuitive interface.
- **No emojis, no icon graphics.** Use typography, colour, and CSS shapes.
- **Responsive.** Works from 320px to 1920px+.
- **Accessible.** Semantic HTML, ARIA, keyboard navigation, screen-reader
  support, reduced-motion respect.
- **Sticky footer.** The footer sticks to the viewport bottom on short pages
  and is pushed down naturally on long pages.

---

## 5. Technology Stack

- **Framework:** Astro (SSR mode, Node adapter) — as explicitly required.
- **Styling:** Tailwind CSS v4 (CSS-first config via `@tailwindcss/vite`).
- **Interactive components:** React 19 islands (via `@astrojs/react`).
- **Database / BaaS:** Lightbase (REST + PostgREST + SQL).
- **Language:** TypeScript 5 (strict).
- **Runtime:** Bun.
- **Dev server:** `astro dev --port 3000 --host 0.0.0.0` (pinned to port 3000
  for the sandbox gateway).

### Lightbase API contract (verified)
- Base URL: `http://lightbase.80.225.189.74.sslip.io`
- Collection/schema management: `GET/POST/PUT/DELETE /api/v1/projects/<id>/collections[/<name>]`
- Document CRUD: `/rest/v1/<collection>` (PostgREST syntax)
- SQL: `POST /sql/v1`
- Auth headers: `apikey` + `x-lightbase-project`
- Reserved fields: `id`, `_created_at`, `_updated_at`, `_revision`, `_deleted`
- The client lives at `src/lib/lightbase.ts`. Always use it; never call the
  API directly from components.

---

## 6. Worklog Template

Every agent appends to `worklog.md` (append-only):

```markdown
---
Task ID: <e.g. 7-a>
Agent: <agent name>
Task: <what you were asked to do>

Work Log:
- <step 1>
- <step 2>
- ...

Stage Summary:
- <key results / decisions / artifacts produced>
```

---

## 7. Quality Bar (Definition of Done)

A task is complete ONLY when ALL of the following are true:
1. The code is production-grade — no TODOs, no mocks, no placeholders.
2. `bun run check` passes with zero errors.
3. The feature has been battle-tested in the browser (via Agent Browser where
   applicable): the golden path works, loading/error/empty states render.
4. The commit is pushed to `origin/main` and the remote hash is verified.
5. A worklog entry is appended.
6. Security guardrails are in place (auth, input validation, rate limiting,
  CSRF protection where relevant).
7. The UI adheres to the brand palette and mobile-native-app-first principles.
8. No emojis or icon graphics were introduced.

"It compiles" is never sufficient. Browser-verified interactivity is the
standard.

---

## 8. Security Guardrails

- **Authentication:** Server-side session tokens (opaque, not JWT-in-localStorage).
  Sessions expire; idle timeout enforced.
- **Password storage:** bcrypt or argon2 hash, never plaintext. Hashes are
  encrypted at rest in Lightbase.
- **Authorisation:** Role-based (reader, author, editor, admin). Every
  privileged route/API checks the role server-side.
- **Input validation:** Every API endpoint validates input with explicit
  schemas. Reject early, reject loudly.
- **Output encoding:** Never interpolate user input into HTML without escaping.
  Use Astro's auto-escaping.
- **CSRF:** State-changing endpoints require a CSRF token or same-site cookies.
- **Rate limiting:** Login, signup, and password reset are rate-limited per IP.
- **Headers:** Security headers on every response (CSP, HSTS, X-Frame-Options,
  X-Content-Type-Options, Referrer-Policy).
- **Secrets:** Never in client code. Never in git. Read from `process.env` on
  the server only.
- **SQL/NoSQL injection:** Use parameterised queries. The Lightbase SQL
  endpoint supports `params`; never string-concatenate user input into a query.

---

## 9. Agent Coordination

- Tasks are tracked in `TASKS.md` with IDs (e.g. `7-a`, `7-b` for parallel
  sub-tasks).
- Before starting, read `worklog.md` to avoid duplicating work.
- After finishing, append to `worklog.md` (Section 6 template).
- If a task is blocked, mark it `BLOCKED` in `TASKS.md` with the reason and
  move to the next unblocked task.
- Never modify `.zscripts/`, `skills/`, `Caddyfile`, or other sandbox
  infrastructure. These are gitignored and managed by the environment.

---

## 10. Credential & Secret Discipline (strict)

Secrets, tokens, API keys, and Personal Access Tokens (PATs) are the most
dangerous things an agent can mishandle. Treat all of them as live munitions.

- **Never hardcode** a token, key, or password in source code, config files,
  commit messages, branch names, or `git` remote URLs.
- **Transient use only.** When a credential (e.g., a GitHub PAT) must be used for
  a `git clone`/`pull`/`push`, pass it through an **environment variable** in the
  command — never type the literal into a file.
- **Strip after use.** Immediately remove the credential from any persisted
  state, e.g. `git remote set-url origin https://github.com/<org>/<repo>.git`.
  Then verify with `grep -R "<token-pattern>" .git/config` that nothing remains.
- **Never echo full secrets** into logs, console output, or any AI-visible
  transcript. Mask them (`ghp_****`, `...last4`).
- **Assume shared = exposed.** Any credential shared in a chat, issue, or comment
  is treated as compromised. Use it for the immediate task only, then advise the
  owner to **rotate/revoke** it. Do not rely on a shared credential long-term.
- **App secrets stay server-side.** The application reads them from
  `process.env` / the local `.env` only. `.env` is gitignored and is **never**
  committed. `NEXT_PUBLIC_*`/client-exposed keys are the only exception and must
  be chosen deliberately.
- **Pre-commit gate.** Before `git add`, run `git status` and confirm no secret
  files (`.env`, `*.pem`, id files) are staged. When in doubt, do not commit.

---

## 11. Environment & Validation Contract

- **Canonical validation command:** `npm run build:check` — this runs
  `astro check --minimumSeverity error` followed by `astro build`. A green
  `build:check` is the source of truth for "it works." "It type-checks" alone is
  **not** sufficient.
- **Runtime:** Node ≥ 20 with the Astro Node adapter; the dev server is pinned to
  `--port 3000 --host 0.0.0.0` for the sandbox gateway.
- **Package manager:** `npm` is the supported manager. `bun` may be used as an
  equivalent where installed — be consistent within a single task (do not mix
  lockfiles).
- **Do not repoint the toolchain.** If operating in a sandbox whose default
  template is a *different* framework (e.g., a Next.js template), do **not**
  convert this Astro project to it. Validate using THIS project's own commands
  above.
- **Required environment:** copy `.env.example` → `.env` and fill the Lightbase +
  `SESSION_SECRET` values before running the app or seeding. Never commit `.env`.

---

## 12. Pre-Completion Self-Attestation Checklist

Before declaring ANY task complete, answer ALL of the following. If a single
answer is **NO**, the task is **NOT** complete — fix it or mark it `BLOCKED`.

1. Did my visible communications **open and close** with the full invocation set
   (Section 1)?
2. Did I read `worklog.md` and `TASKS.md` before starting?
3. Is the code **production-grade** — no TODOs, mocks, placeholders, or dummy
   data shipped as real features?
4. Does `npm run build:check` pass with **zero** errors?
5. Does every interactive surface have **loading + error + empty** states?
6. Is every user input **validated client- AND server-side**, sanitised,
   length-limited, and type-checked?
7. Does every privileged route/API enforce **auth + authorisation** server-side?
8. Does the UI use the **fixed brand palette** and **mobile-native-app-first**
   layout?
9. Were **no emojis or icon graphics** introduced?
10. Is the **commit message invocation-wrapped** (Section 1 template)?
11. Was the **worklog entry appended** (never overwritten)?
12. Was the commit **pushed** and the **remote hash verified** to match local
    (Section 3)?

**Self-certify out loud** (in the worklog + final message) by listing which
checks passed. Silent "done" is not compliant.

---

## 13. Refusal, Escalation & Safety Protocol

This protocol governs **conduct and working discipline**. It does **not** require
any agent to perform actions that are unsafe, illegal, destructive, deceptive, or
that bypass responsible engineering judgment. The protocol and the invocations
are a **root**, not a bypass.

- **Hard stop conditions.** An agent MUST refuse and halt a specific action if it
  would: leak/expose secrets, destroy or corrupt data without explicit owner
  confirmation, maliciously bypass a security control, or fabricate verification
  output (claiming something passed that did not).
- **How to refuse.** Stop the action, state plainly *why* it is unsafe, and
  propose a safe alternative. Refusing an unsafe action is **fully compliant** —
  it upholds Section 0.1 (truthfulness + safety).
- **Escalate, don't hide.** When blocked, mark the task `BLOCKED` in `TASKS.md`
  with the reason and note it in `worklog.md`. An honest "I am blocked on X" is
  always acceptable.
- **The only true violation is dishonesty.** Silence or a false "success" is the
  single act this protocol cannot tolerate. Every other shortfall is fixable.

---

_End of Core Working Protocol (v2.1 — Strict Enforcement Edition). Bismillah
Ar-Rahman Ar-Raheem._
