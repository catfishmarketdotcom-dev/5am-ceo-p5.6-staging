import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Sunrise, Brain, Clock, ShieldCheck } from "lucide-react";
import heroBoardroom from "@/assets/hero-boardroom.jpg";
import { agents } from "@/lib/agents";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "5AM CEO — Your AI Executive Team" },
      {
        name: "description",
        content:
          "While you sleep, your AI executive team works. Wake up at 5 AM to a brief that tells you exactly what to do today.",
      },
      { property: "og:title", content: "5AM CEO — Your AI Executive Team" },
      {
        property: "og:description",
        content:
          "While you sleep, your AI executive team works. Wake up at 5 AM to a brief that tells you exactly what to do today.",
      },
    ],
  }),
  component: Landing,
});

function Landing() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Nav />
      <Hero />
      <Marquee />
      <HowItWorks />
      <Team />
      <BriefPreview />
      <CTA />
      <Footer />
    </div>
  );
}

function Nav() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/40 bg-background/70 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
        <Link to="/" className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-sm bg-gold font-mono text-xs font-bold tracking-tight text-gold-foreground">
            5A
          </span>
          <span className="font-display text-xl tracking-tight">5AM&nbsp;CEO</span>
        </Link>
        <nav className="hidden items-center gap-8 text-sm text-muted-foreground md:flex">
          <a href="#team" className="transition hover:text-foreground">Team</a>
          <a href="#how" className="transition hover:text-foreground">How it works</a>
          <a href="#brief" className="transition hover:text-foreground">The Brief</a>
        </nav>
        <div className="flex items-center gap-3">
          <Link to="/auth" className="hidden text-sm text-muted-foreground transition hover:text-foreground sm:inline">
            Sign in
          </Link>
          <Link
            to="/auth"
            className="inline-flex items-center gap-1.5 rounded-sm bg-gold px-4 py-2 text-sm font-medium text-gold-foreground transition hover:opacity-90"
          >
            Get started <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="relative overflow-hidden bg-dawn">
      <div className="mx-auto grid max-w-7xl gap-12 px-6 pb-24 pt-20 md:grid-cols-2 md:gap-8 md:pb-32 md:pt-28">
        <div className="flex flex-col justify-center">
          <div className="mb-6 inline-flex w-fit items-center gap-2 rounded-full border border-border/60 bg-surface/60 px-3 py-1 text-xs uppercase tracking-[0.18em] text-muted-foreground">
            <Sunrise className="h-3 w-3 text-gold" />
            A boardroom that runs the night shift
          </div>
          <h1 className="font-display text-5xl leading-[1.05] tracking-tight md:text-7xl">
            Your AI executive team works
            <span className="block italic text-gold">while you sleep.</span>
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted-foreground">
            Eight specialised agents — CEO, Scout, Research, Social, Sales, Content,
            Finance, Operations — meet through the night and hand you a single, decisive
            briefing at 5 AM. You wake up knowing exactly what matters today.
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Link
              to="/auth"
              className="inline-flex items-center justify-center gap-2 rounded-sm bg-gold px-6 py-3 text-sm font-medium text-gold-foreground shadow-gold-glow transition hover:opacity-90"
            >
              Start your free trial <ArrowRight className="h-4 w-4" />
            </Link>
            <a
              href="#brief"
              className="inline-flex items-center justify-center rounded-sm border border-border bg-surface/60 px-6 py-3 text-sm font-medium text-foreground transition hover:bg-surface-elevated"
            >
              See a sample brief
            </a>
          </div>
          <dl className="mt-12 grid grid-cols-3 gap-6 border-t border-border/50 pt-8">
            {[
              { k: "8", v: "AI executives" },
              { k: "5:00", v: "delivered daily" },
              { k: "24/7", v: "always working" },
            ].map((s) => (
              <div key={s.v}>
                <dt className="font-display text-3xl text-gold">{s.k}</dt>
                <dd className="mt-1 text-xs uppercase tracking-wider text-muted-foreground">
                  {s.v}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="relative">
          <div className="absolute inset-0 -z-10 bg-gradient-gold opacity-20 blur-3xl" />
          <div className="overflow-hidden rounded-sm border border-border/60 shadow-elegant">
            <img
              src={heroBoardroom}
              alt="An empty executive boardroom at dawn, lit by a single shaft of golden light"
              width={1600}
              height={1100}
              className="h-full w-full object-cover"
            />
          </div>
          <div className="absolute -bottom-6 -left-6 hidden w-72 rounded-sm border border-border bg-surface-elevated p-5 shadow-elegant md:block">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
              <Clock className="h-3 w-3 text-gold" /> Delivered 04:59 AM
            </div>
            <p className="mt-3 font-display text-lg leading-snug">
              "Reply to the Lumen Robotics inbound before noon — close window is &lt; 36h."
            </p>
            <p className="mt-2 text-xs text-muted-foreground">— Avery, your AI CEO</p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Marquee() {
  const items = ["Entrepreneurs", "Solopreneurs", "Startups", "Agencies", "Consultants", "Creators"];
  return (
    <div className="border-y border-border/50 bg-surface/30">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-12 gap-y-3 px-6 py-6 text-xs uppercase tracking-[0.3em] text-muted-foreground">
        {items.map((i) => (
          <span key={i}>{i}</span>
        ))}
      </div>
    </div>
  );
}

function HowItWorks() {
  const steps = [
    {
      icon: Brain,
      title: "They learn your business",
      body: "During onboarding you teach the team your stage, goals, channels, and constraints.",
    },
    {
      icon: Clock,
      title: "They meet through the night",
      body: "Agents share findings, debate priorities, and create tasks for each other autonomously.",
    },
    {
      icon: Sunrise,
      title: "You wake to one decision sheet",
      body: "A single executive briefing — opportunities, risks, revenue, your top three priorities.",
    },
    {
      icon: ShieldCheck,
      title: "You decide. They execute.",
      body: "Approve, defer, or hand back. Drafts and outreach are ready to send the moment you say go.",
    },
  ];
  return (
    <section id="how" className="mx-auto max-w-7xl px-6 py-28">
      <div className="mb-16 max-w-2xl">
        <p className="mb-3 text-xs uppercase tracking-[0.2em] text-gold">The night shift</p>
        <h2 className="font-display text-4xl tracking-tight md:text-5xl">
          A standing 4 AM meeting you never have to attend.
        </h2>
      </div>
      <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-4">
        {steps.map((s, i) => (
          <div
            key={s.title}
            className="group relative rounded-sm border border-border/60 bg-surface p-7 transition hover:border-gold/50"
          >
            <div className="mb-6 flex items-center justify-between">
              <s.icon className="h-6 w-6 text-gold" strokeWidth={1.5} />
              <span className="font-mono text-xs text-muted-foreground">0{i + 1}</span>
            </div>
            <h3 className="mb-2 text-base font-medium">{s.title}</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{s.body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function Team() {
  return (
    <section id="team" className="border-y border-border/50 bg-surface/30 py-28">
      <div className="mx-auto max-w-7xl px-6">
        <div className="mb-16 flex flex-col items-end justify-between gap-6 md:flex-row">
          <div className="max-w-2xl">
            <p className="mb-3 text-xs uppercase tracking-[0.2em] text-gold">The team</p>
            <h2 className="font-display text-4xl tracking-tight md:text-5xl">
              Eight executives. One brief. Zero meetings.
            </h2>
          </div>
          <Link
            to="/auth"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition hover:text-gold"
          >
            Meet them all <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="grid gap-px overflow-hidden rounded-sm border border-border/60 bg-border/60 md:grid-cols-2 lg:grid-cols-4">
          {agents.map((a) => (
            <div key={a.id} className="group flex flex-col gap-3 bg-surface p-7 transition hover:bg-surface-elevated">
              <a.icon className="h-6 w-6 text-gold" strokeWidth={1.5} />
              <div>
                <p className="font-display text-xl leading-tight">{a.name}</p>
                <p className="text-xs uppercase tracking-wider text-muted-foreground">
                  {a.title}
                </p>
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground">{a.blurb}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function BriefPreview() {
  return (
    <section id="brief" className="mx-auto max-w-5xl px-6 py-28">
      <p className="mb-3 text-center text-xs uppercase tracking-[0.2em] text-gold">
        Sample brief · Tuesday, 04:59 AM
      </p>
      <h2 className="text-center font-display text-4xl tracking-tight md:text-5xl">
        Good morning, Alex.
      </h2>
      <p className="mx-auto mt-4 max-w-xl text-center text-muted-foreground">
        Two opportunities worth your attention. One quiet risk. Three decisions for today.
      </p>
      <div className="mt-12 overflow-hidden rounded-sm border border-border bg-surface shadow-elegant">
        <div className="border-b border-border/60 bg-surface-elevated px-8 py-5">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">
            Executive Brief · prepared by Avery
          </p>
        </div>
        <div className="space-y-8 p-8 md:p-12">
          <BriefRow label="Top opportunity">
            Lumen Robotics inbound — $36K/yr retainer. Confidence high. Reply within 36h.
          </BriefRow>
          <BriefRow label="Biggest risk">
            Engineering velocity down 14%. Bottleneck in code review. Theo has a plan.
          </BriefRow>
          <BriefRow label="Today's three">
            <ol className="mt-1 list-decimal space-y-1 pl-5 text-foreground">
              <li>Reply to Lumen Robotics (draft ready).</li>
              <li>Approve Q4 hiring plan — Elena cleared 2 unlocks.</li>
              <li>Decision: pursue UK Department of Health tender by Thursday.</li>
            </ol>
          </BriefRow>
          <BriefRow label="Revenue">
            Pipeline up 12% MoM. Forecast Q close: $214K (Marcus, 79% confidence).
          </BriefRow>
        </div>
      </div>
    </section>
  );
}

function BriefRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[140px_1fr] gap-6 border-b border-border/40 pb-6 last:border-0 last:pb-0">
      <p className="pt-1 text-xs uppercase tracking-wider text-gold">{label}</p>
      <div className="text-base leading-relaxed text-muted-foreground">{children}</div>
    </div>
  );
}

function CTA() {
  return (
    <section className="border-t border-border/50 bg-gradient-midnight py-28">
      <div className="mx-auto max-w-3xl px-6 text-center">
        <h2 className="font-display text-4xl tracking-tight md:text-6xl">
          Tomorrow at 5 AM,
          <span className="block italic text-gold">be the most prepared person in the room.</span>
        </h2>
        <Link
          to="/auth"
          className="mt-10 inline-flex items-center gap-2 rounded-sm bg-gold px-7 py-3.5 text-sm font-medium text-gold-foreground shadow-gold-glow transition hover:opacity-90"
        >
          Start your free trial <ArrowRight className="h-4 w-4" />
        </Link>
        <p className="mt-4 text-xs uppercase tracking-wider text-muted-foreground">
          No credit card · 14-day trial
        </p>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-border/50 bg-background py-10">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-6 text-xs text-muted-foreground md:flex-row">
        <p>© {new Date().getFullYear()} 5AM CEO. The boardroom that never sleeps.</p>
        <p className="font-mono uppercase tracking-wider">v0.3 · private beta</p>
      </div>
    </footer>
  );
}
