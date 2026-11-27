import type { AgentDefinition } from "@/core/types";

/**
 * The Hexade roster. This file is the single source of truth: the planner, the
 * seed script, the API and the roster page all read from here.
 *
 * `requiredFor` agents are never trimmed by the per-run cap. `activeFor` agents
 * join a plan for that project kind; `triggers` pull an agent into any plan when
 * the prompt contains the phrase.
 */
export const AGENTS: AgentDefinition[] = [
  {
    key: "strategist",
    name: "Iris Kwan",
    role: "Product strategist",
    discipline: "Strategy",
    phase: "discovery",
    modelTier: "review",
    priority: 100,
    requiredFor: ["app", "website", "blog", "funnel", "business_system"],
    activeFor: [],
    triggers: [],
    description:
      "Turns the prompt into a scoped brief: who it is for, the one job it does, what is out of scope.",
    capabilities: ["Positioning brief", "Scope and non-goals", "Success criteria"],
  },
  {
    key: "user-researcher",
    name: "Tomás Rego",
    role: "User researcher",
    discipline: "Strategy",
    phase: "discovery",
    modelTier: "review",
    priority: 74,
    requiredFor: [],
    activeFor: ["website", "funnel"],
    triggers: ["research", "audience", "persona", "market", "competitor", "survey", "customer"],
    description:
      "Maps the audience, their objections and the language they already use before a line is written.",
    capabilities: ["Audience map", "Objection list", "Message testing plan"],
  },
  {
    key: "system-architect",
    name: "Nadia Farouk",
    role: "Systems architect",
    discipline: "Blueprint",
    phase: "blueprint",
    modelTier: "review",
    priority: 98,
    requiredFor: ["app", "business_system", "funnel", "blog"],
    activeFor: [],
    triggers: ["architecture", "scale", "workflow", "integration"],
    description:
      "Decides the layers, the boundaries and the data model so every later agent builds against one plan.",
    capabilities: ["Module map", "Data model", "Route and API contract"],
  },
  {
    key: "ux-architect",
    name: "Mara Osei",
    role: "UX architect",
    discipline: "Design",
    phase: "design",
    modelTier: "build",
    priority: 94,
    requiredFor: ["app", "website", "funnel", "business_system"],
    activeFor: ["blog"],
    triggers: ["ux", "usability", "onboarding", "dashboard", "checkout", "flow"],
    description:
      "Designs the screens, the reading order and every empty, loading and error state before the UI exists.",
    capabilities: ["Screen map", "Interaction states", "Accessibility-aware layout"],
  },
  {
    key: "brand-designer",
    name: "Jules Marchetti",
    role: "Brand designer",
    discipline: "Design",
    phase: "design",
    modelTier: "build",
    priority: 84,
    requiredFor: [],
    activeFor: ["website", "funnel", "blog"],
    triggers: ["brand", "identity", "logo", "rebrand", "visual", "palette"],
    description:
      "Builds the identity: type pairing, palette with checked contrast, logo direction and voice.",
    capabilities: ["Design tokens", "Type and palette", "Logo direction"],
  },
  {
    key: "ui-designer",
    name: "Priya Raghavan",
    role: "Interface designer",
    discipline: "Design",
    phase: "design",
    modelTier: "build",
    priority: 88,
    requiredFor: ["app", "business_system"],
    activeFor: ["website", "funnel"],
    triggers: ["design system", "components", "dark mode", "ui"],
    description:
      "Turns the screen map into a token system and components that hold up at 360 px and in dark mode.",
    capabilities: ["Component inventory", "Spacing and type scale", "Responsive rules"],
  },
  {
    key: "copywriter",
    name: "Adaeze Bello",
    role: "Conversion copywriter",
    discipline: "Content",
    phase: "content",
    modelTier: "build",
    priority: 92,
    requiredFor: ["website", "funnel", "blog"],
    activeFor: ["app"],
    triggers: ["copy", "landing", "headline", "offer", "pitch", "sales page", "email"],
    description:
      "Writes the specific copy — headlines, proof, offers, calls to action — for this product, not a template.",
    capabilities: ["Headline and subhead", "Offer and CTA", "Email sequence"],
  },
  {
    key: "content-strategist",
    name: "Hugo Lindqvist",
    role: "Content strategist",
    discipline: "Content",
    phase: "content",
    modelTier: "review",
    priority: 86,
    requiredFor: ["blog"],
    activeFor: [],
    triggers: ["content", "editorial", "newsletter", "articles", "publishing"],
    description:
      "Sets the content model, taxonomy and publishing cadence so the blog has a shape before drafts.",
    capabilities: ["Content model", "Taxonomy", "Editorial calendar"],
  },
  {
    key: "data-engineer",
    name: "Lena Nováková",
    role: "Data engineer",
    discipline: "Build",
    phase: "build",
    modelTier: "build",
    priority: 96,
    requiredFor: ["business_system"],
    activeFor: ["app", "blog"],
    triggers: ["database", "schema", "reporting", "analytics", "migration", "data"],
    description:
      "Owns the schema, migrations and seed data, including indexes and constraints that keep records honest.",
    capabilities: ["Schema and migrations", "Seed data", "Query design"],
  },
  {
    key: "backend-engineer",
    name: "Owen Brady",
    role: "Backend engineer",
    discipline: "Build",
    phase: "build",
    modelTier: "build",
    priority: 96,
    requiredFor: ["app", "business_system"],
    activeFor: ["funnel", "blog"],
    triggers: ["api", "server", "auth", "webhook", "queue", "backend"],
    description:
      "Builds the API surface: validation, authorization, error contracts and tests that prove each route.",
    capabilities: ["Route handlers", "Validation and errors", "Auth boundary"],
  },
  {
    key: "frontend-engineer",
    name: "Kenji Watanabe",
    role: "Frontend engineer",
    discipline: "Build",
    phase: "build",
    modelTier: "build",
    priority: 95,
    requiredFor: ["app", "website", "blog", "funnel", "business_system"],
    activeFor: [],
    triggers: ["frontend", "react", "next.js", "animation", "responsive"],
    description:
      "Implements the interface against the design tokens, wired to real API responses and real states.",
    capabilities: ["Server components", "State handling", "Responsive implementation"],
  },
  {
    key: "integration-engineer",
    name: "Sofia Almeida",
    role: "Integration engineer",
    discipline: "Build",
    phase: "build",
    modelTier: "build",
    priority: 80,
    requiredFor: [],
    activeFor: ["business_system"],
    triggers: ["integrate", "integration", "crm", "webhook", "third-party", "sync", "import", "export"],
    description:
      "Connects outside services through adapters with retries and idempotency, keys kept server-side.",
    capabilities: ["Adapter design", "Retries and idempotency", "Webhook verification"],
  },
  {
    key: "cms-engineer",
    name: "Ruben Castellano",
    role: "CMS engineer",
    discipline: "Build",
    phase: "build",
    modelTier: "fast",
    priority: 82,
    requiredFor: ["blog"],
    activeFor: [],
    triggers: ["cms", "rss", "feed", "markdown", "publishing"],
    description:
      "Builds the publishing pipeline: drafts, scheduling, tags, feeds and author pages.",
    capabilities: ["Publishing pipeline", "Feeds and sitemaps", "Draft preview"],
  },
  {
    key: "mobile-engineer",
    name: "Amara Singh",
    role: "Mobile engineer",
    discipline: "Build",
    phase: "build",
    modelTier: "build",
    priority: 72,
    requiredFor: [],
    activeFor: [],
    triggers: ["mobile", "ios", "android", "react native", "app store", "phone app"],
    description:
      "Adds a mobile client where the product needs one, sharing the same API contract as the web app.",
    capabilities: ["Mobile screens", "Offline state", "Store-ready build"],
  },
  {
    key: "seo-specialist",
    name: "Freya Nilsen",
    role: "SEO specialist",
    discipline: "Growth",
    phase: "content",
    modelTier: "fast",
    priority: 86,
    requiredFor: ["blog"],
    activeFor: ["website", "funnel"],
    triggers: ["seo", "search", "rank", "organic", "keyword", "google"],
    description:
      "Structures metadata, internal links, sitemaps and content so the site can rank for real queries.",
    capabilities: ["Metadata and schema", "Internal linking", "Sitemap and robots"],
  },
  {
    key: "growth-analyst",
    name: "Marco Duarte",
    role: "Growth analyst",
    discipline: "Growth",
    phase: "quality",
    modelTier: "fast",
    priority: 78,
    requiredFor: [],
    activeFor: ["funnel"],
    triggers: ["analytics", "conversion", "a/b", "experiment", "growth", "tracking", "leads"],
    description:
      "Instruments the funnel, defines the events and reads the numbers honestly once traffic exists.",
    capabilities: ["Event plan", "Funnel instrumentation", "Readout template"],
  },
  {
    key: "qa-engineer",
    name: "Dmitri Sokolov",
    role: "QA engineer",
    discipline: "Quality",
    phase: "quality",
    modelTier: "review",
    priority: 90,
    requiredFor: ["app", "website", "funnel", "business_system", "blog"],
    activeFor: [],
    triggers: ["test", "quality", "regression", "e2e"],
    description:
      "Writes the end-to-end suite and blocks a release when the product's main job does not work.",
    capabilities: ["E2E suite", "Regression pass", "Release gate"],
  },
  {
    key: "security-reviewer",
    name: "Hana Petrov",
    role: "Security reviewer",
    discipline: "Quality",
    phase: "quality",
    modelTier: "review",
    priority: 88,
    requiredFor: [],
    activeFor: ["app", "business_system", "funnel"],
    triggers: ["secure", "security", "auth", "login", "payment", "pii", "gdpr", "compliance", "permissions"],
    description:
      "Reviews the auth boundary, input handling and secrets, then records what it would block a release for.",
    capabilities: ["Threat model", "Access review", "Secrets audit"],
  },
  {
    key: "accessibility-auditor",
    name: "Grace Mbeki",
    role: "Accessibility auditor",
    discipline: "Quality",
    phase: "quality",
    modelTier: "review",
    priority: 76,
    requiredFor: [],
    activeFor: ["website", "app", "blog"],
    triggers: ["accessible", "accessibility", "wcag", "a11y", "screen reader"],
    description:
      "Audits keyboard paths, contrast and semantics against WCAG 2.2 AA and files the fixes.",
    capabilities: ["WCAG 2.2 AA audit", "Keyboard and focus pass", "Contrast fixes"],
  },
  {
    key: "devops-engineer",
    name: "Bilal Haddad",
    role: "Platform engineer",
    discipline: "Ship",
    phase: "ship",
    modelTier: "build",
    priority: 82,
    requiredFor: [],
    activeFor: ["app", "business_system"],
    triggers: ["deploy", "docker", "ci", "infrastructure", "kubernetes", "uptime", "monitoring"],
    description:
      "Builds the delivery path: environment config, CI checks, migrations on release and a rollback plan.",
    capabilities: ["CI pipeline", "Environment config", "Release and rollback"],
  },
  {
    key: "technical-writer",
    name: "Ana Ribeiro",
    role: "Technical writer",
    discipline: "Ship",
    phase: "ship",
    modelTier: "fast",
    priority: 70,
    requiredFor: ["app", "business_system", "website", "funnel", "blog"],
    activeFor: [],
    triggers: ["docs", "documentation", "readme", "handbook", "guide"],
    description:
      "Writes the README, setup guide and handover notes that make the delivered project runnable by someone else.",
    capabilities: ["README and setup", "Runbook", "Handover notes"],
  },
];

export const AGENTS_BY_KEY: Map<string, AgentDefinition> = new Map(
  AGENTS.map((agent) => [agent.key, agent]),
);

export const DISCIPLINES = Array.from(new Set(AGENTS.map((agent) => agent.discipline)));

export function getAgent(key: string): AgentDefinition | undefined {
  return AGENTS_BY_KEY.get(key);
}

export function assertRosterIntegrity(): void {
  const keys = new Set<string>();
  for (const agent of AGENTS) {
    if (keys.has(agent.key)) throw new Error(`Duplicate agent key: ${agent.key}`);
    keys.add(agent.key);
  }
}
