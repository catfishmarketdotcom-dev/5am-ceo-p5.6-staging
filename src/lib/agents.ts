import {
  Crown,
  Compass,
  Microscope,
  TrendingUp,
  PenLine,
  Wallet,
  Cog,
  Radio,
  type LucideIcon,
} from "lucide-react";

export type AgentRole =
  | "ceo"
  | "scout"
  | "research"
  | "social"
  | "sales"
  | "content"
  | "finance"
  | "operations";

export type Agent = {
  id: AgentRole;
  name: string;
  title: string;
  initials: string;
  blurb: string;
  icon: LucideIcon;
};

// Canonical roster of AI executives. Identity + persona only — runtime stats
// (last report, tasks completed, status) come from agent_logs / tasks tables.
export const agents: Agent[] = [
  {
    id: "ceo",
    name: "Avery",
    title: "Chief Executive",
    initials: "AV",
    blurb:
      "Synthesizes every report into your morning brief, prioritizes the day, and flags what only you can decide.",
    icon: Crown,
  },
  {
    id: "scout",
    name: "Rhea",
    title: "Opportunity Scout",
    initials: "RH",
    blurb:
      "Sweeps the open web, tenders, and competitor signals for partnerships, deals, and market gaps.",
    icon: Compass,
  },
  {
    id: "research",
    name: "Iris",
    title: "Head of Research",
    initials: "IR",
    blurb:
      "Tracks industry trends, competitor moves, and emerging tech relevant to your stage and sector.",
    icon: Microscope,
  },
  {
    id: "social",
    name: "Nova",
    title: "Head of Social Intelligence",
    initials: "NV",
    blurb:
      "Listens across Reddit, X, and the open web for brand mentions, buying intent, and reputation risks — with a reply drafted and ready.",
    icon: Radio,
  },
  {
    id: "sales",
    name: "Marcus",
    title: "Head of Revenue",
    initials: "MA",
    blurb:
      "Scores leads, drafts outreach and proposals, and predicts which deals will close this quarter.",
    icon: TrendingUp,
  },
  {
    id: "content",
    name: "Juno",
    title: "Marketing Director",
    initials: "JU",
    blurb:
      "Drafts your week of LinkedIn, X, and blog content tailored to the voice and goals you set.",
    icon: PenLine,
  },
  {
    id: "finance",
    name: "Elena",
    title: "Chief Financial Officer",
    initials: "EL",
    blurb:
      "Watches revenue, burn, and runway. Flags the financial risks that compound if ignored.",
    icon: Wallet,
  },
  {
    id: "operations",
    name: "Theo",
    title: "Chief Operating Officer",
    initials: "TH",
    blurb:
      "Monitors projects and deadlines, surfaces bottlenecks, and proposes the next action plan.",
    icon: Cog,
  },
];

export const agentById = Object.fromEntries(agents.map((a) => [a.id, a])) as Record<
  AgentRole,
  Agent
>;

// Resolve any free-form agent string (from briefs/tasks/logs) to a roster entry.
export function resolveAgent(key?: string | null): Agent | null {
  if (!key) return null;
  const k = key.toLowerCase().trim();
  if (k in agentById) return agentById[k as AgentRole];
  return agents.find((a) => a.name.toLowerCase() === k || a.title.toLowerCase() === k) ?? null;
}
