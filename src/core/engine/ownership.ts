/**
 * File ownership rules. An agent may create files in its own scope and replace
 * the files it already owns; anything else becomes a patch for review, so two
 * agents can never silently overwrite each other's work.
 */

export type Claim = { path: string; agentKey: string; taskKey: string };
export type ExistingArtifact = { path: string; agentKey: string | null; checksum: string | null };

export type WriteDecision =
  | { kind: "write"; claim: boolean; reason: string }
  | { kind: "patch"; reason: string };

export function normalizePath(path: string): string {
  return path
    .trim()
    .replace(/^\.\//, "")
    .replace(/^\/+/, "")
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/");
}

/** Glob matcher for file scopes: `*` stays in one segment, `**` spans segments. */
export function inScope(path: string, scope: string[]): boolean {
  const target = normalizePath(path);
  return scope.some((pattern) => {
    const source = normalizePath(pattern)
      .split("*")
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
      .join("*")
      .replace(/\*\*/g, "\u0000")
      .replace(/\*/g, "[^/]*")
      .replace(/\u0000/g, ".*");
    return new RegExp(`^${source}$`).test(target);
  });
}

export function decideWrite(input: {
  path: string;
  agentKey: string;
  taskKey: string;
  scope: string[];
  content: string;
  claims: Claim[];
  artifacts: ExistingArtifact[];
  checksum: (content: string) => string;
}): WriteDecision {
  const path = normalizePath(input.path);
  if (!path) return { kind: "patch", reason: "empty path" };

  if (!inScope(path, input.scope)) {
    return { kind: "patch", reason: `outside ${input.agentKey} scope (${input.scope.join(", ")})` };
  }

  const claim = input.claims.find((entry) => entry.path === path);
  if (claim && claim.agentKey !== input.agentKey) {
    return { kind: "patch", reason: `owned by ${claim.agentKey} on task ${claim.taskKey}` };
  }

  const existing = input.artifacts.find((entry) => entry.path === path);
  if (existing) {
    const same = existing.checksum === input.checksum(input.content);
    if (same) return { kind: "write", claim: !claim, reason: "identical content" };
    if (existing.agentKey && existing.agentKey !== input.agentKey) {
      return { kind: "patch", reason: `existing file written by ${existing.agentKey}` };
    }
  }

  return { kind: "write", claim: !claim, reason: claim ? "replace own file" : "new file" };
}
