# 5AM CEO

> A boardroom that runs the night shift. Eight AI executives meet while you sleep and deliver one decisive briefing at 5:00 AM.

---

## Table of Contents

1. [Product Overview](#product-overview)
2. [Architecture & Tech Stack](#architecture--tech-stack)
3. [Current Status](#current-status)
4. [Launch Blockers](#launch-blockers)
5. [Investor Brief](#investor-brief)
6. [Admin Brief](#admin-brief)
7. [User Brief](#user-brief)
8. [Roadmap](#roadmap)
9. [Development Guide](#development-guide)

---

## Product Overview

5AM CEO is an AI executive agent platform for entrepreneurs, solopreneurs, and startups. Instead of hiring a full C-suite, users get a team of eight specialized AI agents that collaborate autonomously overnight and produce a single, actionable executive briefing every morning at 5:00 AM.

### The Agent Team

| Agent | Name | Title | Core Responsibility |
|---|---|---|---|
| CEO | Avery | Chief Executive | Synthesizes all reports into the morning brief, prioritizes decisions, and flags what only the user can decide. |
| Scout | Rhea | Opportunity Scout | Sweeps the web, tenders, and competitor signals via Firecrawl for partnerships, deals, and market gaps. |
| Research | Iris | Head of Research | Tracks industry trends, competitor moves, and emerging tech. |
| Social | Nova | Head of Social Intelligence | Listens across Reddit, X, and the open web for brand mentions, buying intent, and reputation risks — drafts on-brand replies. |
| Sales | Marcus | Head of Revenue | Scores leads, drafts outreach, predicts deal close probability. |
| Content | Juno | Marketing Director | Drafts LinkedIn, X, and blog content tailored to the user's voice. |
| Finance | Elena | Chief Financial Officer | Watches revenue, burn, runway, and flags financial risks. |
| Operations | Theo | Chief Operating Officer | Monitors projects, surfaces bottlenecks, proposes action plans. |

### The Brief

Every morning at 5:00 AM, the user receives:
- **Top opportunity** — the highest-ROI deal or lead to pursue today
- **Biggest risk** — the one thing that could derail the week if ignored
- **Today's three** — the three decisions the user must make today
- **Revenue snapshot** — pipeline health, forecast, and confidence score
- **Agent activity log** — what each agent worked on overnight

### Target Users
- Entrepreneurs and solopreneurs
- Seed to Series A startups
- Agencies and consultancies
- Content creators and thought leaders

---

## Architecture & Tech Stack

```text
Frontend          TanStack Start (React 19 + Vite 7 + Tailwind CSS v4)
Routing           TanStack Router (file-based, type-safe)
Backend           TanStack Server Functions (createServerFn)
Database          Supabase (Postgres + RLS + Auth)
AI/LLM            Lovable AI Gateway (agent orchestration, brief generation)
Styling           Tailwind CSS v4 with custom OKLCH design tokens
UI Components     shadcn/ui + Radix primitives
Charts            Recharts
Icons             Lucide React
```

### Design System — "Midnight Executive"

- **Primary**: Warm gold (`oklch(0.78 0.11 78)`) — signals premium, decisive, dawn
- **Background**: Deep navy (`oklch(0.16 0.02 260)`) — calm, authoritative, night-shift
- **Surfaces**: Elevated dark cards with subtle border glow
- **Typography**: Cormorant Garamond (display, serif) + Inter (body, sans-serif)
- **Signature**: A gold-to-cream dawn gradient (`--gradient-dawn`) used in hero and CTAs

### Key Files

```text
src/
  styles.css                    # Global design tokens, OKLCH colors, font imports
  lib/mock-data.ts              # Agent definitions, dashboard data, opportunities, tasks
  routes/
    index.tsx                   # Marketing landing page
    dashboard.tsx              # Dashboard layout (sidebar + command center)
    dashboard.index.tsx          # Command Center (stats, brief, activity)
    dashboard.briefing.tsx       # Full morning brief view
    dashboard.team.tsx           # Agent roster and metrics
    dashboard.opportunities.tsx  # Opportunities pipeline
    dashboard.tasks.tsx          # Task management
    dashboard.conversations.tsx  # Agent-to-agent chat logs
    dashboard.settings.tsx       # User settings
  components/
    dashboard-shell.tsx          # Dashboard layout component
  integrations/supabase/         # Supabase client, auth, middleware
```

---

## Phase 0 — Security and Data Integrity

Implemented November 21, 2026. See [the verification report](docs/phase0-report.md) for changed files, PASS results, and remaining limitations.

- Scheduled brief requests reject public keys, missing headers, malformed bearer tokens, and incorrect credentials with a generic HTTP 401.
- `CRON_SECRET` is private server configuration. Managed schedules use the separately managed `LOVABLE_CRON_SECRET` with timing-safe verification and rotation support. Neither credential is client configuration.
- Every dashboard view inherits a profile-completion check from the dashboard parent; onboarding remains accessible behind the normal sign-in gate.
- Nova is Social Intelligence; Iris is Research. New social prompts, replies, activity logs, and labels use Nova. Historical rows are not rewritten.
- Scout and Social return structured outcomes: success, no results, paused, missing configuration, search failure, AI failure, rate limit, or data failure. Failures are visible instead of masquerading as empty results.
- Paused Scout, Social, and CEO executions stop before external work. Settings are rechecked before persistence. Brief-generated tasks and opportunities exclude paused and unknown agent identities.
- Brief synthesis no longer instructs AI to invent demo customers, revenue, or completed work. Recommendations remain proposals, not executed workflows.

### Scheduled briefs

The legacy public-key schedule is inactive. Its replacement, `generate-morning-briefs-private`, checks the existing `/api/public/hooks/generate-briefs` callback every 15 minutes (96 checks/day). The hosted callback has **not been published or production-tested** in this phase. Publish the hardened app before relying on scheduled delivery. Invalid legacy callers now receive 401.

### Tests

```bash
bun test ./src/lib/phase0.test.js
```

Tests use isolated fake providers to exercise errors and prove paused executions never call a provider; they do not seed simulated app data. Signed-in preview verification uses a temporary real app account and exercises onboarding, persisted pause settings, server calls, and HTTP authorization.

## Current Status

**Phase**: P2 organisation-based tenancy implemented; acceptance **CONDITIONAL**, not production readiness. See [the phase register](docs/phase-acceptance.md) and [P2 report](docs/phase2-report.md).
**Status**: Organisation/business switching, five membership roles, organisation settings, invitation links, role changes and removal are connected to real records. Scout and Nova retain live integrations, but successful live AI output and hosted scheduled delivery remain unverified gates from P1.
**Data**: Organisation-owned `org_*` tables are the active source; creator UUIDs are attribution. Historical IDs, timestamps and relationships were preserved, and original user-owned tables remain deprecated, access-revoked compatibility copies. Personal profiles and platform roles remain separate.

### P2 verification

- 48 unit/regression tests, nine live reliability tests and 19 live organisation-security tests passed: **76 tests / 221 assertions, zero final failures**.
- Two real test users exercised A/B isolation, all five roles, verified-email invitation acceptance, replay rejection, shared cooldowns, cross-business daily briefs and revocation-before-save rejection.
- Signed-in preview verified organisation/business creation, saved profile/task reload, tenant switching, viewer restrictions, member removal and 390px/950px layouts; forged server-function IDs were denied.
- Fresh empty-backend replay, elapsed invitation expiry, organisation suspension/account deletion stress checks, live AI success and hosted delivery remain open. Invitations are copyable links, not sent email. No billing or n8n was added.

### What Works Today
- Marketing landing page with full narrative, eight-agent showcase, and sample brief
- Email + Google auth, 3-step onboarding wizard, editable in Settings
- AI-generated morning brief (Lovable AI Gateway → Gemini 2.5 Flash) with orchestrated agent roles
- Scout: live Firecrawl sweep → opportunities pipeline
- Nova: keyword-driven Reddit / X / web listening → unified Social Inbox with sentiment, intent scoring, and AI-drafted replies (regeneratable by tone)
- Editable agent prompts and task list in Settings
- Organisation and business selectors, organisation profile, members, invitation links, role management and removal
- Command Center, Morning Brief, Social Inbox, Executive Team, Opportunities, Tasks, Agent Comms, Settings — all wired to real DB reads
- Dark "Midnight Executive" theme, responsive design

### What Is Still Placeholder / In Progress
- Morning schedule: privately authenticated replacement configured; publication and hosted delivery verification still pending
- Stripe billing and trial gating
- Email / Telegram / WhatsApp brief delivery
- Direct-reply back to Reddit / X from the Social Inbox (Copy works; send is next)
- Meta / Google Business / WhatsApp connectors for the Social module (Reddit + X + open web live via Firecrawl)

---

## Launch Blockers

These must be resolved before the product can launch to paying users. Priority is ordered by criticality.

### 🔴 P0 — Block Launch

| # | Blocker | Description | Effort | Owner |
|---|---------|-------------|--------|-------|
| 1 | **Auth & Onboarding** | Implement Supabase auth (email + Google OAuth). Build a 3-step onboarding wizard (business stage, goals, channels, constraints) so agents can personalize output. | 3–4 days | Backend + Frontend |
| 2 | **AI Brief Generation** | Wire the Lovable AI Gateway to produce a real morning brief from user profile + business data. The CEO agent (Avery) must synthesize inputs from other agent roles into a structured, actionable brief. | 3–5 days | AI + Backend |
| 3 | **User Data Model** | Create Supabase tables: `profiles`, `businesses`, `briefs`, `opportunities`, `tasks`, `agent_logs`. Enable RLS. Connect dashboard views to real DB reads instead of mock data. | 2–3 days | Backend |
| 4 | **Brief Delivery & Scheduling** | Build a cron mechanism (Supabase pg_cron or edge function) that triggers brief generation at 5:00 AM user-local time. Store the brief in the DB and surface it in the dashboard. | 2–3 days | Backend |
| 5 | **Payment & Plans** | Integrate Stripe for subscriptions. Implement a 14-day free trial. Build plan selection (Solo, Team, Enterprise) and billing dashboard. | 3–4 days | Backend + Frontend |

### 🟡 P1 — Soft Launch Acceptable, Must Fix Within 30 Days

| # | Blocker | Description | Effort |
|---|---------|-------------|--------|
| 6 | **Agent Activity Simulation** | Generate realistic agent-to-agent conversation logs and task completion data so the dashboard feels alive. This can be synthetic but must vary per user and per day. | 2 days |
| 7 | **Opportunity Pipeline** | Connect the Scout agent to real data sources (web scraping, tender APIs, RSS feeds) or generate plausible opportunities from user profile + sector. | 3–4 days |
| 8 | **Task Management** | Replace mock tasks with real tasks extracted from the brief. Allow users to approve, defer, or assign tasks. | 2 days |
| 9 | **Mobile App Polish** | Test all dashboard views on mobile. Fix sidebar navigation, table overflows, and chart responsiveness. | 1–2 days |
| 10 | **Analytics & Instrumentation** | Add event tracking (PostHog or Mixpanel) for key funnels: signup → onboarding → first brief → daily active. | 1–2 days |

### 🟢 P2 — Post-Launch Enhancements

| # | Feature | Description | Effort |
|---|---------|-------------|--------|
| 11 | **Email Delivery** | Send the brief as a formatted email at 5:00 AM for users who prefer inbox over dashboard. | 2 days |
| 12 | **Telegram / WhatsApp Bots** | Deliver brief summary and urgent alerts via messaging platforms. | 3–4 days |
| 13 | **Voice Briefing** | Text-to-speech audio version of the brief for commute listening. | 2 days |
| 14 | **Calendar Integration** | Sync tasks and decisions to Google Calendar / Outlook. | 2–3 days |
| 15 | **CRM Integrations** | Connect HubSpot, Salesforce, or Pipedrive so Sales agent (Marcus) works with real pipeline data. | 4–5 days |
| 16 | **Custom Agents** | Allow users to define their own agent roles, prompts, and workflows. | 5–7 days |
| 17 | **White Label / Enterprise** | Multi-tenant admin panel, custom branding, and SSO (SAML). | 7–10 days |

---

## Investor Brief

### The Problem
Entrepreneurs and small teams cannot afford a full C-suite, yet they face the same strategic decisions: Where is the revenue? What risks are coming? What three things matter today? Most founders wake up to 40 Slack notifications, 3 email threads, and zero clarity.

### The Solution
5AM CEO replaces the need for a full executive team with a team of AI agents that collaborate overnight. The user wakes up to one brief — not forty notifications. One decision sheet — not a scattered inbox.

### Market
- **TAM**: $15B+ — AI productivity and decision-support tools for SMBs
- **SAM**: $3B+ — AI executive assistants, strategy automation, and briefing tools for startups and solopreneurs
- **SOM**: $150M — Early adopters: 50,000 solopreneurs and 10,000 seed/Series A startups at $100–$500/mo

### Business Model
- **Solo Plan**: $49/month — 1 user, 7 agents, daily brief, dashboard
- **Team Plan**: $149/month — Up to 5 users, shared brief, team task sync, integrations
- **Enterprise**: $499+/month — Custom agents, white label, SSO, dedicated support
- **14-day free trial** on all plans. Annual billing = 2 months free.

### Traction (Post-Launch Targets)
- Month 1: 200 free trial signups, 20% activation, 5% paid conversion
- Month 3: 1,000 active users, $8K MRR
- Month 6: 5,000 active users, $40K MRR, 10% monthly churn
- Month 12: 15,000 active users, $150K MRR, expansion revenue from Team/Enterprise upgrades

### Competitive Moat
1. **Agent Orchestration**: Not a single chatbot — a team of specialized agents that debate, delegate, and synthesize. The multi-agent graph is defensible.
2. **Brief Format**: The "5 AM brief" is a branded, habit-forming product format. Users come back every morning.
3. **Vertical Depth**: Agents learn the user's business, sector, and goals. Switching costs rise with every brief.
4. **Integration Network**: CRM, calendar, email, and messaging integrations make the platform sticky.

### Funding Ask
**Seeking**: $500K–$1M seed round
**Use of Funds**:
- 40% AI/ML engineering (agent orchestration, brief quality, fine-tuning)
- 30% Product & design (mobile app, onboarding, integrations)
- 20% Go-to-market (content, partnerships, paid acquisition)
- 10% Operations & legal

### Why Now
- GPT-4-class models are finally reliable enough for structured business output
- Solopreneur economy is exploding (73M in the US alone)
- AI agent frameworks (LangChain, AutoGPT) have matured — but no one has productized them into a polished, daily-use executive tool
- The "notification fatigue" problem is universal and worsening

---

## Admin Brief

This section is for the internal team and operators running the platform.

### Infrastructure
- **Frontend**: Vercel (or Lovable Cloud) edge deployment
- **Database**: Supabase — Postgres with RLS, Auth, Storage, Realtime
- **AI**: Lovable AI Gateway for agent orchestration and LLM calls
- **Edge Functions**: Supabase Edge Functions for webhooks, cron, and third-party API calls
- **Scheduling**: Supabase pg_cron for 5:00 AM brief generation triggers
- **Payments**: Stripe (via standard_connectors or direct integration)
- **Monitoring**: Supabase logs + Vercel analytics. Add Sentry for error tracking before launch.

### User Roles & Access

| Role | Permissions |
|------|-------------|
| **Super Admin** | Full platform access, user impersonation, billing overrides, migration tools |
| **Support Admin** | Read-only user profiles, ability to view/resend briefs, manage refunds |
| **User** | Own dashboard, team briefs (if on Team plan), settings, billing history |
| **Team Member** | Access to shared briefs and tasks, no billing or plan changes |

### Database Schema (Planned)

```text
public.profiles          — user profile, timezone, business_id
public.businesses        — business name, stage, sector, goals, channels
public.briefs            — daily brief content, generated_at, status
public.opportunities     — title, value, impact, difficulty, source, status
public.tasks             — title, due, owner, priority, status, brief_id
public.agent_logs        — agent, action, timestamp, metadata
public.subscriptions     — stripe_subscription_id, plan, status, current_period_end
public.user_roles        — user_id, role (admin, support, user)
```

All tables must have RLS policies and `GRANT` statements. The `user_roles` table is separate from `profiles` (never store roles on profiles table).

### Key Metrics to Track
- **Activation**: Signup → Onboarding complete → First brief generated
- **Engagement**: Daily brief opens, task completion rate, agent activity views
- **Retention**: D1, D7, D30 retention; monthly churn rate
- **Revenue**: MRR, ARPU, LTV, CAC, trial-to-paid conversion
- **AI Quality**: Brief helpfulness rating (thumbs up/down), agent confidence scores

### Admin Dashboard (Future)
- User growth chart
- Daily brief generation volume and success rate
- AI token spend and cost per brief
- Support ticket volume and resolution time
- Churn cohort analysis
- Revenue and MRR dashboard

### Operational Runbooks
- **Brief Generation Failure**: Check cron logs, retry manually via admin panel, notify affected users
- **AI Quality Degradation**: Monitor thumbs-down rate; if >10%, pause auto-generation and investigate prompt
- **Payment Failure**: Stripe webhook → email user → 3-day grace period → downgrade to free
- **Security Incident**: Rotate API keys, audit RLS policies, review agent_logs for anomalies

---

## User Brief

This is the guide a new user sees after signing up.

### Welcome to 5AM CEO

You now have a boardroom that never sleeps. Seven AI executives work overnight so you can wake up prepared.

### Your First 5 Minutes

1. **Complete your profile** — Tell us your business stage, sector, and top 3 goals. The agents use this to personalize everything.
2. **Set your timezone** — The brief arrives at 5:00 AM your time. Not ours. Yours.
3. **Connect your tools** (optional) — Link your calendar, CRM, or email to give the agents real data to work with.
4. **Receive your first brief** — It will be ready within 24 hours. After that, every morning at 5:00 AM.

### Reading Your Brief

Each morning, you will see:

- **Top Opportunity** — The one deal, lead, or tender worth your focus today. Includes value, confidence, and deadline.
- **Biggest Risk** — The one thing that could hurt you if ignored. Includes severity and suggested action.
- **Today's Three** — The three decisions you must make today. Each has a recommended action and a draft ready for your approval.
- **Revenue Snapshot** — Pipeline health, forecast, and what changed since yesterday.
- **Agent Activity** — A log of what each agent worked on overnight. You can dig into any agent's full report.

### Taking Action

Every recommendation in the brief has one of three actions:
- **Approve** — The agent proceeds (e.g., sends the draft email, posts the content, schedules the meeting).
- **Defer** — The agent parks it and will re-surface it if conditions change.
- **Reject / Modify** — You edit the draft or tell the agent why it is wrong. It learns.

### Managing Your Team

Visit the **Team** tab to see each agent's performance, confidence score, and recent activity. You can:
- Adjust an agent's focus (e.g., tell Scout to watch healthcare tenders more closely)
- Pause an agent if its output is not useful
- Request a deep-dive report from any agent on demand

### Tasks & Opportunities

- **Tasks** — Extracted from the brief. Mark them done, delegate, or reschedule. The agents will follow up.
- **Opportunities** — A living pipeline of deals, tenders, and partnerships the Scout and Sales agents have found. Filter by impact, difficulty, and value.

### Settings & Preferences

- **Brief format** — Choose long-form (narrative) or bullet-point (scannable)
- **Delivery** — Dashboard only, or also email (coming soon)
- **Tone** — Direct and decisive, or warm and advisory
- **Alert threshold** — Only notify me for high-priority items, or everything

### Support

- **Help Center**: [docs.5amceo.com](https://docs.5amceo.com) (future)
- **Email**: support@5amceo.com
- **Chat**: In-app chat with our human support team (and eventually, an AI support agent)

---

## Roadmap

### Q3 2024 — MVP Launch
- Auth, onboarding, and user profiles
- Real AI brief generation
- Dashboard with all 7 agent views
- Stripe billing and 14-day trial
- Mobile-responsive design
- Basic analytics

### Q4 2024 — Growth & Retention
- Email delivery of the brief
- Agent activity simulation and conversation logs
- Opportunity pipeline from real data sources
- Task management with calendar sync
- Referral program
- Onboarding optimization based on funnel data

### Q1 2025 — Platform Expansion
- Telegram and WhatsApp bots
- Voice briefing (TTS)
- Custom agent builder (users define their own agents)
- HubSpot / Salesforce / Pipedrive integrations
- Team plan with shared briefs and collaboration
- API for third-party developers

### Q2 2025 — Enterprise & Scale
- White label version
- Multi-company management
- Enterprise SSO (SAML, SCIM)
- Advanced analytics and reporting
- Dedicated account management
- SOC 2 Type II compliance

---

## Development Guide

### Prerequisites
- Node.js 20+
- Bun (preferred) or npm
- A Supabase project (for auth and database)
- A Lovable AI Gateway key (for agent orchestration)

### Setup

```bash
# Install dependencies
bun install

# Start the dev server
bun dev

# Build for production
bun run build
```

### Environment Variables

Private values are stored in Lovable Cloud’s encrypted secret store, never in committed `.env` files. Do not create `VITE_` versions of private credentials. Managed secrets are provisioned by their integrations.

```text
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=
VITE_SUPABASE_PROJECT_ID=
SUPABASE_SERVICE_ROLE_KEY=      # server-only, never expose to client
STRIPE_SECRET_KEY=              # server-only
STRIPE_PUBLISHABLE_KEY=
LOVABLE_API_KEY=                # server-only, managed Lovable AI credential
FIRECRAWL_API_KEY=              # server-only, connector-managed search credential
CRON_SECRET=                   # server-only, encrypted app-owned private bearer credential
LOVABLE_CRON_SECRET=            # server-only, integration-managed scheduling credential
LOVABLE_CRON_SECRET_PREVIOUS=   # optional server-only rotation credential
```

### Adding a New Dashboard View

1. Create `src/routes/dashboard.{view-name}.tsx`
2. Export a `Route` component using `createFileRoute("/dashboard/{view-name}")`
3. Add the route to the sidebar navigation in `src/components/dashboard-shell.tsx`
4. The TanStack Router plugin will auto-generate the route tree on next build

### Adding a New Agent

1. Add the agent definition to `src/lib/mock-data.ts` (or to the database if backend is live)
2. Add an icon import from `lucide-react`
3. Include the agent in the dashboard team view and landing page team section
4. Ensure the CEO agent's synthesis logic includes the new agent's output in the brief

---

## License

Proprietary — 5AM CEO, Inc. All rights reserved.

## Contact

- Product & Engineering: team@5amceo.com
- Investor Relations: investors@5amceo.com
- Support: support@5amceo.com
