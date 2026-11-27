export const APP = {
  name: "Hexade",
  wordmark: "HEXADE",
  tagline: "One prompt. Sixteen specialists.",
  summary:
    "Describe the product you want. Hexade convenes a specialist crew — strategy, design, copy, data, engineering, growth, QA, security, ops, docs — and plans the build end to end.",
  version: "0.1.0",
  phaseLabel: "Phase 3 · Execution",
  plannerVersion: "planner-v1",
  maxAgentsDefault: 16,
} as const;

export const LIMITS = {
  promptMin: 20,
  promptMax: 4000,
  titleMax: 90,
  runsListDefault: 20,
  runsListMax: 50,
} as const;

export const PROJECT_KINDS = [
  {
    value: "app",
    label: "Web app",
    blurb: "Accounts, data, dashboards — a working product.",
    example:
      "A subscription tracker for freelancers with invoices, recurring clients and monthly revenue charts",
  },
  {
    value: "website",
    label: "Website",
    blurb: "A marketing site that explains and converts.",
    example:
      "A marketing site for a two-person architecture studio in Lisbon, with project case studies and a contact form",
  },
  {
    value: "blog",
    label: "Blog",
    blurb: "Editorial publishing with search and feeds.",
    example:
      "A technical blog for a data engineering consultancy, with tags, author pages and an RSS feed",
  },
  {
    value: "funnel",
    label: "Sales funnel",
    blurb: "Landing page, offer, capture, follow-up.",
    example:
      "A lead funnel for a paid four-week pottery course in Austin, with waitlist capture and email follow-up",
  },
  {
    value: "business_system",
    label: "Business system",
    blurb: "Internal tools, workflows and records.",
    example:
      "An internal tool for a small logistics firm to track shipments, drivers and delivery exceptions",
  },
] as const;

export type ProjectKind = (typeof PROJECT_KINDS)[number]["value"];

export const PROJECT_KIND_VALUES = PROJECT_KINDS.map((kind) => kind.value) as ProjectKind[];

export function projectKindLabel(kind: ProjectKind): string {
  return PROJECT_KINDS.find((entry) => entry.value === kind)?.label ?? kind;
}

export const PHASES = [
  { key: "discovery", label: "Discovery", blurb: "What we are building and for whom" },
  { key: "blueprint", label: "Blueprint", blurb: "Architecture and data model" },
  { key: "design", label: "Design", blurb: "Interface, identity and system" },
  { key: "content", label: "Content", blurb: "Copy that carries the offer" },
  { key: "build", label: "Build", blurb: "Code, schema and integrations" },
  { key: "quality", label: "Quality", blurb: "Tests, security and access" },
  { key: "ship", label: "Ship", blurb: "Operations and documentation" },
] as const;

export type Phase = (typeof PHASES)[number]["key"];

export const PHASE_ORDER: Record<Phase, number> = {
  discovery: 0,
  blueprint: 1,
  design: 2,
  content: 3,
  build: 4,
  quality: 5,
  ship: 6,
};

export function phaseLabel(phase: Phase): string {
  return PHASES.find((entry) => entry.key === phase)?.label ?? phase;
}
