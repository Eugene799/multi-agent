import { describe, expect, it } from "vitest";

import { decideWrite, inScope, normalizePath } from "@/core/engine/ownership";

const checksum = (content: string) => `hash:${content.length}:${content.slice(0, 8)}`;

describe("file scope matching", () => {
  it("matches a nested glob", () => {
    expect(inScope("src/app/page.tsx", ["src/app/**"])).toBe(true);
    expect(inScope("src/components/button.tsx", ["src/app/**"])).toBe(false);
  });

  it("keeps a single star inside one segment", () => {
    expect(inScope("docs/brief.md", ["docs/*.md"])).toBe(true);
    expect(inScope("docs/deep/brief.md", ["docs/*.md"])).toBe(false);
  });

  it("normalises paths before matching", () => {
    expect(normalizePath("./docs//brief.md")).toBe("docs/brief.md");
    expect(inScope("/docs/brief.md", ["docs/**"])).toBe(true);
  });

  it("accepts an exact file name", () => {
    expect(inScope("Dockerfile", ["Dockerfile"])).toBe(true);
    expect(inScope("Dockerfile.dev", ["Dockerfile"])).toBe(false);
  });
});

describe("ownership decisions", () => {
  const base = {
    agentKey: "frontend-engineer",
    taskKey: "frontend-engineer",
    scope: ["src/app/**"],
    content: "export default function Page() {}",
    checksum,
  };

  it("lets an agent create a new file in its scope and claim it", () => {
    const decision = decideWrite({ ...base, path: "src/app/page.tsx", claims: [], artifacts: [] });
    expect(decision).toEqual({ kind: "write", claim: true, reason: "new file" });
  });

  it("lets an agent replace a file it already owns", () => {
    const decision = decideWrite({
      ...base,
      path: "src/app/page.tsx",
      claims: [{ path: "src/app/page.tsx", agentKey: "frontend-engineer", taskKey: "frontend-engineer" }],
      artifacts: [{ path: "src/app/page.tsx", agentKey: "frontend-engineer", checksum: "other" }],
    });
    expect(decision.kind).toBe("write");
  });

  it("turns a write to another agent's file into a patch", () => {
    const decision = decideWrite({
      ...base,
      path: "src/app/page.tsx",
      claims: [{ path: "src/app/page.tsx", agentKey: "backend-engineer", taskKey: "backend-engineer" }],
      artifacts: [],
    });
    expect(decision).toEqual({
      kind: "patch",
      reason: "owned by backend-engineer on task backend-engineer",
    });
  });

  it("turns a write outside the agent's scope into a patch", () => {
    const decision = decideWrite({
      ...base,
      path: "src/server/db.ts",
      claims: [],
      artifacts: [],
    });
    expect(decision.kind).toBe("patch");
    if (decision.kind === "patch") expect(decision.reason).toContain("outside");
  });

  it("does not claim a file again when the content is identical", () => {
    const content = "export const x = 1;";
    const decision = decideWrite({
      ...base,
      path: "src/app/page.tsx",
      content,
      claims: [{ path: "src/app/page.tsx", agentKey: "frontend-engineer", taskKey: "frontend-engineer" }],
      artifacts: [{ path: "src/app/page.tsx", agentKey: "frontend-engineer", checksum: checksum(content) }],
    });
    expect(decision).toEqual({ kind: "write", claim: false, reason: "identical content" });
  });

  it("patches a file another agent wrote even without a claim row", () => {
    const decision = decideWrite({
      ...base,
      path: "src/app/page.tsx",
      claims: [],
      artifacts: [{ path: "src/app/page.tsx", agentKey: "ui-designer", checksum: "other" }],
    });
    expect(decision.kind).toBe("patch");
  });
});
