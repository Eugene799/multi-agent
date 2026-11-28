import { describe, expect, it } from "vitest";

import {
  assessDeployability,
  buildReleaseManifest,
  safeRelativePath,
} from "@/core/deploy/manifest";

describe("safeRelativePath", () => {
  it("keeps plain relative paths and strips a leading ./", () => {
    expect(safeRelativePath("./src/app/page.tsx")).toBe("src/app/page.tsx");
    expect(safeRelativePath("index.html")).toBe("index.html");
  });

  it("rejects absolute and escaping paths", () => {
    expect(safeRelativePath("/etc/passwd")).toBeNull();
    expect(safeRelativePath("../secrets.env")).toBeNull();
    expect(safeRelativePath("a/../../b")).toBeNull();
    expect(safeRelativePath("   ")).toBeNull();
  });
});

describe("assessDeployability", () => {
  it("allows a complete run with no failing tests", () => {
    expect(assessDeployability("complete", [{ status: "passed" }])).toEqual({
      deployable: true,
      blockers: [],
    });
  });

  it("blocks an unfinished run and names it", () => {
    const verdict = assessDeployability("running", []);
    expect(verdict.deployable).toBe(false);
    expect(verdict.blockers.join(" ")).toContain("running");
  });

  it("blocks a complete run with a failing test", () => {
    const verdict = assessDeployability("complete", [
      { status: "passed" },
      { status: "failed" },
    ]);
    expect(verdict.deployable).toBe(false);
    expect(verdict.blockers.join(" ")).toContain("1 test(s)");
  });
});

describe("buildReleaseManifest", () => {
  it("checksums every file and totals the bytes", () => {
    const manifest = buildReleaseManifest([
      { path: "site/index.html", content: "<h1>hi</h1>", bytes: 99, kind: "source" },
      { path: "site/app.css", content: "body{}", bytes: 99, kind: "source" },
    ]);

    expect(manifest.files.map((file) => file.path)).toEqual(["site/app.css", "site/index.html"]);
    expect(manifest.totalBytes).toBe("<h1>hi</h1>".length + "body{}".length);
    expect(manifest.files[0]?.sha256).toHaveLength(64);
    expect(manifest.entrypoint).toBe("site/index.html");
  });

  it("drops unsafe paths and falls back to any html file", () => {
    const manifest = buildReleaseManifest([
      { path: "../escape.txt", content: "x", bytes: 1, kind: "source" },
      { path: "docs/report.htm.html", content: "<p>x</p>", bytes: 1, kind: "source" },
    ]);

    expect(manifest.files.map((file) => file.path)).toEqual(["docs/report.htm.html"]);
    expect(manifest.entrypoint).toBe("docs/report.htm.html");
  });

  it("returns no entrypoint for a bundle with no html", () => {
    const manifest = buildReleaseManifest([
      { path: "README.md", content: "# hi", bytes: 4, kind: "doc" },
    ]);
    expect(manifest.entrypoint).toBeNull();
  });
});
