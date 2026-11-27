import { describe, expect, it } from "vitest";
import { extractJsonObject, extractJsonObjects } from "./executor";

describe("extractJsonObjects", () => {
  it("parses a bare object", () => {
    expect(extractJsonObjects('{"a":1}')).toEqual([{ a: 1 }]);
  });

  it("strips a json code fence", () => {
    expect(extractJsonObjects('```json\n{"a":1}\n```')).toEqual([{ a: 1 }]);
  });

  it("returns every top-level object when the model echoes two", () => {
    const text = 'Schema:\n{"files":[],"summary":"example"}\nAnswer:\n{"files":[{"path":"a.ts"}],"summary":"real"}';
    expect(extractJsonObjects(text)).toEqual([
      { files: [], summary: "example" },
      { files: [{ path: "a.ts" }], summary: "real" },
    ]);
    expect(extractJsonObject(text)).toEqual({ files: [{ path: "a.ts" }], summary: "real" });
  });

  it("ignores braces inside strings and trailing prose", () => {
    const text = '{"summary":"uses {braces} and \\"quotes\\"","files":[]} Done.';
    expect(extractJsonObjects(text)).toEqual([{ summary: 'uses {braces} and "quotes"', files: [] }]);
  });

  it("does not span two objects into one invalid slice", () => {
    const text = '{"files":[]}\n{"files":[]}';
    for (const candidate of extractJsonObjects(text)) {
      expect(candidate).toEqual({ files: [] });
    }
  });

  it("throws when there is no json", () => {
    expect(() => extractJsonObjects("no json here")).toThrow(/no JSON object/i);
  });

  it("throws a parse error when the object is truncated", () => {
    expect(() => extractJsonObjects('{"files":[{"path":"a.ts"')).toThrow(/not valid JSON/i);
  });
});
