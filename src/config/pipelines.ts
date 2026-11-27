import type { ProjectKind } from "@/config/app";

export type KindPipeline = {
  kind: ProjectKind;
  definition: string;
  deliverables: string[];
  done: string;
};

export const KIND_PIPELINES: Record<ProjectKind, KindPipeline> = {
  app: {
    kind: "app",
    definition: "A working product with accounts, persisted records and the core screens a user needs.",
    deliverables: [
      "Database schema and migrations",
      "API routes with validation and auth boundary",
      "Core screens wired to real data",
      "End-to-end test of the main job",
      "Deployment configuration and README",
    ],
    done: "A new user can sign up, create their first record, reload, and find it still there.",
  },
  website: {
    kind: "website",
    definition: "A marketing site that states the offer, shows proof and gives a clear next step.",
    deliverables: [
      "Information architecture and page map",
      "Design tokens, type and imagery direction",
      "Copy for every section",
      "Responsive build with metadata and sitemap",
      "Accessibility and link checks",
    ],
    done: "Every page loads at 360 px without sideways scroll and the primary call to action works.",
  },
  blog: {
    kind: "blog",
    definition: "An editorial site with a content model, publishing flow and discovery.",
    deliverables: [
      "Content model and taxonomy",
      "Author, tag and archive routes",
      "Post rendering with metadata",
      "RSS feed and sitemap",
      "Indexing and accessibility pass",
    ],
    done: "A new post can be published, appears in the index, its tag page and the feed.",
  },
  funnel: {
    kind: "funnel",
    definition: "A conversion path from first headline to captured lead and follow-up.",
    deliverables: [
      "Offer and audience research",
      "Landing page copy and layout",
      "Capture form with validation and storage",
      "Follow-up email sequence",
      "Event tracking plan for the funnel",
    ],
    done: "A visitor submits the form, the lead is stored, and the event is recorded.",
  },
  business_system: {
    kind: "business_system",
    definition: "An internal tool where a team records, finds and moves operational work.",
    deliverables: [
      "Process map and roles",
      "Records schema with migrations",
      "Screens for the daily workflow",
      "Roles and permissions",
      "Runbook and handover documentation",
    ],
    done: "An operator can create a record, move it through its states, and the history is kept.",
  },
};

export function getPipeline(kind: ProjectKind): KindPipeline {
  return KIND_PIPELINES[kind];
}
