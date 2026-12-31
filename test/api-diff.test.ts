import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { apiDiffExitCode, diffOpenApi, formatApiDiff, loadOpenApiFile } from "../src/api-diff.js";

const root = join(import.meta.dirname, "..");
const fixture = (name: string) => join(root, "test", "fixtures", "api-diff", name);
const kinds = (oldName: string, newName: string) => diffOpenApi(fixture(oldName), fixture(newName)).breaking.map((c) => c.kind);
const cli = (args: string[]) =>
  spawnSync(process.execPath, [join(root, "dist", "cli.js"), ...args], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, NO_COLOR: "1" },
  });

function writeSpec(doc: unknown): string {
  const dir = mkdtempSync(join(tmpdir(), "faultplane-api-diff-"));
  const file = join(dir, "spec.json");
  writeFileSync(file, JSON.stringify(doc));
  return file;
}

function spec(paths: Record<string, unknown>, schemas?: Record<string, unknown>): Record<string, unknown> {
  return {
    openapi: "3.0.3",
    info: { title: "Notes", version: "1.0.0" },
    paths,
    ...(schemas ? { components: { schemas } } : {}),
  };
}

function postBody(schema: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    "/notes": {
      post: {
        operationId: "createNote",
        requestBody: { required: true, content: { "application/json": { schema } } },
        responses: { "201": { description: "created" } },
        ...extra,
      },
    },
  };
}

function postResponse(schema: unknown): Record<string, unknown> {
  return {
    "/notes": {
      post: {
        operationId: "createNote",
        requestBody: { required: true, content: { "application/json": { schema: { type: "object" } } } },
        responses: {
          "201": { description: "created", content: { "application/json": { schema } } },
        },
      },
    },
  };
}

function fanoutSpec(changedLeaf = false): Record<string, unknown> {
  const schemas: Record<string, unknown> = {};
  for (let i = 0; i < 40; i++) {
    const properties: Record<string, unknown> = {};
    for (const [name, step] of [
      ["a", 1],
      ["b", 2],
      ["c", 3],
    ] as const) {
      const next = i + step;
      properties[name] = next < 40 ? { $ref: `#/components/schemas/S${next}` } : { type: "string" };
    }
    if (i === 39 && changedLeaf) properties.a = { type: "integer" };
    schemas[`S${i}`] = { type: "object", properties };
  }
  return spec(postBody({ $ref: "#/components/schemas/S0" }), schemas);
}

describe("api-diff", () => {
  it("reads JSON and YAML OpenAPI 3 files", () => {
    expect(loadOpenApiFile(fixture("notes-v1.json")).doc.openapi).toBe("3.0.3");
    expect(loadOpenApiFile(fixture("notes-v1.yaml")).doc.openapi).toBe("3.0.3");
    expect(diffOpenApi(fixture("notes-v1.json"), fixture("notes-v1.yaml")).breaking).toEqual([]);
  });

  it("reports an operation removed", () => {
    const result = diffOpenApi(fixture("notes-v1.json"), fixture("notes-removed-op.json"));
    expect(result.breaking.some((c) => c.kind === "operation_removed" && c.operation === "POST /notes")).toBe(true);
    expect(apiDiffExitCode(result)).toBe(1);
  });

  it("reports a request field that became required", () => {
    expect(kinds("notes-v1.json", "notes-required.json")).toContain("request_field_newly_required");
    expect(diffOpenApi(fixture("notes-v1.json"), fixture("notes-required.json")).breaking.some((c) => c.field === "body.title")).toBe(true);
  });

  it("reports a request field removed", () => {
    expect(diffOpenApi(fixture("notes-v1.json"), fixture("notes-field-removed.json")).breaking.some((c) => c.kind === "request_field_removed" && c.field === "body.body")).toBe(true);
  });

  it("reports a request enum value removed", () => {
    expect(diffOpenApi(fixture("notes-v1.json"), fixture("notes-enum-removed.json")).breaking.some((c) => c.kind === "request_enum_value_removed" && c.detail.includes("published"))).toBe(true);
  });

  it("reports a type change", () => {
    expect(diffOpenApi(fixture("notes-v1.json"), fixture("notes-type-changed.json")).breaking.some((c) => c.kind === "type_changed" && c.field === "201.body.id")).toBe(true);
  });

  it("reports a success response field removed", () => {
    const result = diffOpenApi(fixture("notes-v1.json"), fixture("notes-response-removed.json"));
    expect(result.breaking.some((c) => c.kind === "success_response_field_removed" && (c.field === "201.body.owner" || c.field === "200.body.owner"))).toBe(true);
  });

  it("reports a success response field made optional", () => {
    const result = diffOpenApi(fixture("notes-v1.json"), fixture("notes-response-optional.json"));
    expect(result.breaking.some((c) => c.kind === "success_response_field_made_optional" && (c.field === "201.body.owner" || c.field === "200.body.owner"))).toBe(true);
  });

  it("accepts a non-breaking change", () => {
    const result = diffOpenApi(fixture("notes-v1.json"), fixture("notes-nonbreaking.json"));
    expect(result.breaking).toEqual([]);
    expect(result.notChecked).toEqual([]);
    expect(apiDiffExitCode(result)).toBe(0);
  });

  it("resolves a cyclic local $ref", () => {
    const same = diffOpenApi(fixture("tree-cycle.json"), fixture("tree-cycle.json"));
    expect(same.breaking).toEqual([]);
    expect(same.notChecked).toEqual([]);
    const changed = diffOpenApi(fixture("tree-cycle.json"), fixture("tree-cycle-changed.json"));
    expect(changed.breaking.some((c) => c.kind === "request_field_removed" && c.field === "body.child")).toBe(true);
  });

  it("finishes a fan-out of 40 schemas that each refer to the next three in under 2 seconds", () => {
    const oldFile = writeSpec(fanoutSpec());
    const sameFile = writeSpec(fanoutSpec());
    const started = Date.now();
    const same = diffOpenApi(oldFile, sameFile);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(same.breaking).toEqual([]);
    expect(apiDiffExitCode(same)).toBe(0);

    const changedFile = writeSpec(fanoutSpec(true));
    const changedStarted = Date.now();
    const changed = diffOpenApi(oldFile, changedFile);
    expect(Date.now() - changedStarted).toBeLessThan(2000);
    expect(changed.breaking.some((c) => c.kind === "type_changed")).toBe(true);
  });

  it("reports a change at the far end of a cycle", () => {
    const result = diffOpenApi(fixture("tree-cycle-far.json"), fixture("tree-cycle-far-changed.json"));
    expect(result.breaking.some((c) => c.kind === "request_field_removed" && (c.field === "body.child.extra" || c.field === "body.extra"))).toBe(true);
  });

  it("does not treat a new optional object or optional body as newly required fields", () => {
    const oldOptional = writeSpec(
      spec(
        postBody({
          type: "object",
          properties: { title: { type: "string" } },
        }),
      ),
    );
    const newOptionalObject = writeSpec(
      spec(
        postBody({
          type: "object",
          properties: {
            title: { type: "string" },
            meta: { type: "object", required: ["source"], properties: { source: { type: "string" } } },
          },
        }),
      ),
    );
    expect(diffOpenApi(oldOptional, newOptionalObject).breaking).toEqual([]);

    const oldNoBody = writeSpec(
      spec({
        "/notes": { post: { operationId: "createNote", responses: { "201": { description: "created" } } } },
      }),
    );
    const newOptionalBody = writeSpec(
      spec({
        "/notes": {
          post: {
            operationId: "createNote",
            requestBody: {
              required: false,
              content: {
                "application/json": {
                  schema: { type: "object", required: ["title"], properties: { title: { type: "string" } } },
                },
              },
            },
            responses: { "201": { description: "created" } },
          },
        },
      }),
    );
    expect(diffOpenApi(oldNoBody, newOptionalBody).breaking).toEqual([]);
  });

  it("reports a newly required parent object once", () => {
    const oldFile = writeSpec(spec(postBody({ type: "object", properties: { title: { type: "string" } } })));
    const newFile = writeSpec(
      spec(
        postBody({
          type: "object",
          required: ["meta"],
          properties: {
            title: { type: "string" },
            meta: { type: "object", required: ["source"], properties: { source: { type: "string" } } },
          },
        }),
      ),
    );
    const result = diffOpenApi(oldFile, newFile);
    expect(result.breaking.filter((c) => c.kind === "request_field_newly_required").map((c) => c.field)).toEqual(["body.meta"]);
  });

  it("reports a removed object once, not every field inside it", () => {
    const oldFile = writeSpec(
      spec(
        postBody({
          type: "object",
          properties: {
            title: { type: "string" },
            meta: { type: "object", properties: { source: { type: "string" }, tag: { type: "string" } } },
          },
        }),
      ),
    );
    const newFile = writeSpec(spec(postBody({ type: "object", properties: { title: { type: "string" } } })));
    const removed = diffOpenApi(oldFile, newFile).breaking.filter((c) => c.kind === "request_field_removed");
    expect(removed.map((c) => c.field)).toEqual(["body.meta"]);
  });

  it("treats request type widening as safe and narrowing as a break", () => {
    const oldNarrow = writeSpec(spec(postBody({ type: "object", properties: { n: { type: "integer" } } })));
    const newWide = writeSpec(spec(postBody({ type: "object", properties: { n: { type: "number" } } })));
    expect(diffOpenApi(oldNarrow, newWide).breaking).toEqual([]);
    expect(diffOpenApi(newWide, oldNarrow).breaking.some((c) => c.kind === "type_changed" && c.field === "body.n")).toBe(true);

    const oldString = writeSpec(spec(postBody({ type: "object", properties: { n: { type: "string" } } })));
    const newUnion = writeSpec(spec(postBody({ type: "object", properties: { n: { type: ["string", "number"] } } })));
    expect(diffOpenApi(oldString, newUnion).breaking).toEqual([]);
    expect(diffOpenApi(newUnion, oldString).breaking.some((c) => c.kind === "type_changed")).toBe(true);

    const oldAny = writeSpec(spec(postBody({ type: "object", properties: { n: {} } })));
    expect(diffOpenApi(oldAny, oldString).breaking.some((c) => c.kind === "type_changed")).toBe(true);
    expect(diffOpenApi(oldString, oldAny).breaking).toEqual([]);
  });

  it("treats response type widening as a break and narrowing as safe", () => {
    const oldInt = writeSpec(spec(postResponse({ type: "object", properties: { n: { type: "integer" } } })));
    const newNum = writeSpec(spec(postResponse({ type: "object", properties: { n: { type: "number" } } })));
    expect(diffOpenApi(oldInt, newNum).breaking.some((c) => c.kind === "type_changed" && c.field === "201.body.n")).toBe(true);
    expect(diffOpenApi(newNum, oldInt).breaking).toEqual([]);

    const oldString = writeSpec(spec(postResponse({ type: "object", properties: { n: { type: "string" } } })));
    const newUnion = writeSpec(spec(postResponse({ type: "object", properties: { n: { type: ["string", "number"] } } })));
    expect(diffOpenApi(oldString, newUnion).breaking.some((c) => c.kind === "type_changed")).toBe(true);
    expect(diffOpenApi(newUnion, oldString).breaking).toEqual([]);

    const oldAny = writeSpec(spec(postResponse({ type: "object", properties: { n: {} } })));
    expect(diffOpenApi(oldAny, oldString).breaking).toEqual([]);
    expect(diffOpenApi(oldString, oldAny).breaking.some((c) => c.kind === "type_changed")).toBe(true);
  });

  it("reports a request field that gained an enum", () => {
    const oldFile = writeSpec(spec(postBody({ type: "object", properties: { status: { type: "string" } } })));
    const newFile = writeSpec(spec(postBody({ type: "object", properties: { status: { type: "string", enum: ["draft"] } } })));
    expect(diffOpenApi(oldFile, newFile).breaking.some((c) => c.field === "body.status" && /enum/.test(c.detail))).toBe(true);
  });

  it("does not report a new success response enum value", () => {
    const oldFile = writeSpec(spec(postResponse({ type: "object", properties: { status: { type: "string", enum: ["draft"] } } })));
    const newFile = writeSpec(spec(postResponse({ type: "object", properties: { status: { type: "string", enum: ["draft", "published"] } } })));
    const result = diffOpenApi(oldFile, newFile);
    expect(result.breaking).toEqual([]);
    expect(apiDiffExitCode(result)).toBe(0);
  });

  it("treats a renamed path parameter as the same operation", () => {
    const result = diffOpenApi(fixture("notes-v1.json"), fixture("notes-path-renamed.json"));
    expect(result.breaking.some((c) => c.kind === "operation_removed")).toBe(false);
    expect(apiDiffExitCode(result)).toBe(0);
  });

  it("marks differing additionalProperties, format and limits as not checked", () => {
    const oldFile = writeSpec(
      spec(
        postBody({
          type: "object",
          additionalProperties: true,
          properties: { title: { type: "string", maxLength: 20, format: "email" } },
        }),
      ),
    );
    const newFile = writeSpec(
      spec(
        postBody({
          type: "object",
          additionalProperties: false,
          properties: { title: { type: "string", maxLength: 8, format: "uuid", pattern: "^[a-z]+$" } },
        }),
      ),
    );
    const result = diffOpenApi(oldFile, newFile);
    expect(result.notChecked.some((n) => n.reason.includes("additionalProperties"))).toBe(true);
    expect(result.notChecked.some((n) => n.reason.includes("format"))).toBe(true);
    expect(result.notChecked.some((n) => n.reason.includes("maxLength") || n.reason.includes("pattern"))).toBe(true);
    expect(apiDiffExitCode(result)).toBe(1);

    const same = diffOpenApi(oldFile, oldFile);
    expect(same.notChecked).toEqual([]);
    expect(apiDiffExitCode(same)).toBe(0);
  });

  it("allows an identical remote $ref and reports a changed remote $ref", () => {
    const same = diffOpenApi(fixture("remote-ref.json"), fixture("remote-ref.json"));
    expect(same.notChecked).toEqual([]);
    expect(apiDiffExitCode(same)).toBe(0);
    expect(formatApiDiff(same)).toContain("no breaking changes");

    const changed = diffOpenApi(fixture("remote-ref.json"), fixture("remote-ref-changed.json"));
    expect(changed.notChecked.some((n) => n.reason.includes("remote $ref"))).toBe(true);
    expect(apiDiffExitCode(changed)).toBe(1);
  });

  it("allows an identical unsupported construct and reports a changed one", () => {
    const same = diffOpenApi(fixture("oneof.json"), fixture("oneof.json"));
    expect(same.notChecked).toEqual([]);
    expect(apiDiffExitCode(same)).toBe(0);

    const changed = diffOpenApi(fixture("oneof.json"), fixture("oneof-changed.json"));
    expect(changed.notChecked.some((n) => n.reason.includes("oneOf"))).toBe(true);
    expect(apiDiffExitCode(changed)).toBe(1);
  });

  describe("nothing is skipped silently", () => {
    const get = (schema: unknown) => ({ get: { responses: { "200": { description: "ok", content: { "application/json": { schema } } } } } });
    const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
    const obj = (properties: Record<string, unknown>) => ({ type: "object", properties });

    it("sees a change behind a reference inside anyOf, in every operation that uses it", () => {
      const doc = (type: string, description: string) =>
        writeSpec(spec({ "/a": get({ anyOf: [ref("Pet")] }), "/b": get({ anyOf: [ref("Pet")] }) }, { Pet: { description, ...obj({ title: { type } }) } }));
      const changed = diffOpenApi(doc("string", "a"), doc("integer", "a"));
      expect(changed.notChecked.map((n) => n.operation).sort()).toEqual(["GET /a", "GET /b"]);
      expect(apiDiffExitCode(diffOpenApi(doc("string", "a"), doc("string", "other words")))).toBe(0);
    });

    it("finishes on a 3.1 cycle whose reference has keys beside it, and still sees its change", () => {
      const doc = (type: string) =>
        writeSpec({ ...spec({ "/a": get(ref("Node")) }, { Node: obj({ next: { ...ref("Node"), description: "the next one" }, name: { type } }) }), openapi: "3.1.0" });
      expect(apiDiffExitCode(diffOpenApi(doc("string"), doc("string")))).toBe(0);
      expect(diffOpenApi(doc("string"), doc("integer")).breaking.map((c) => c.kind)).toEqual(["type_changed"]);
    });

    it("keeps both the target's fields and the ones beside a 3.1 reference", () => {
      const doc = (base: Record<string, unknown>) =>
        writeSpec({ ...spec({ "/a": get({ ...ref("Base"), properties: { extra: { type: "string" } } }) }, { Base: obj(base) }), openapi: "3.1.0" });
      const result = diffOpenApi(doc({ id: { type: "string" } }), doc({}));
      expect(result.breaking.map((c) => c.field)).toEqual(["200.body.id"]);
    });

    it("survives a schema that includes itself through allOf", () => {
      const file = writeSpec(spec({ "/a": get(ref("Loop")) }, { Loop: { allOf: [ref("Loop"), obj({ id: { type: "string" } })] } }));
      expect(apiDiffExitCode(diffOpenApi(file, file))).toBe(0);
    });

    it("reports a remote reference that changed in a parameter, response, path or allOf", () => {
      const doc = (v: string) => {
        const remote = { $ref: `https://api.example.com/${v}.json` };
        return writeSpec(
          spec({
            "/param": { get: { parameters: [remote], responses: {} } },
            "/response": { get: { responses: { "200": remote } } },
            "/path": remote,
            "/allof": get({ allOf: [remote, obj({ id: { type: "string" } })] }),
          }),
        );
      };
      const v1 = doc("v1");
      expect(apiDiffExitCode(diffOpenApi(v1, v1))).toBe(0);
      const text = diffOpenApi(v1, doc("v2")).notChecked.map((n) => `${n.operation ?? ""} ${n.location}`).join("\n");
      for (const where of ["/param", "/response", "/path", "/allof"]) expect(text).toContain(where);
    });

    it("reads references of an allOf part from the file that part is in", () => {
      const doc = (type: string) => {
        const dir = mkdtempSync(join(tmpdir(), "faultplane-api-diff-"));
        writeFileSync(join(dir, "parts.json"), JSON.stringify({ openapi: "3.0.3", components: { schemas: { Part: obj({ size: ref("Size") }), Size: { type } } } }));
        const main = join(dir, "spec.json");
        writeFileSync(main, JSON.stringify(spec({ "/a": get({ allOf: [{ $ref: "parts.json#/components/schemas/Part" }] }) }, { Size: { type: "boolean" } })));
        return main;
      };
      expect(diffOpenApi(doc("string"), doc("integer")).breaking.map((c) => c.detail)).toEqual([
        "response field 200.body.size type changed from string to integer",
      ]);
    });
  });

  it("exits 0 when every readable fixture is compared with itself", () => {
    const dir = join(root, "test", "fixtures", "api-diff");
    for (const name of readdirSync(dir)) {
      if (!name.endsWith(".json") && !name.endsWith(".yaml") && !name.endsWith(".yml")) continue;
      if (name === "bad.json") continue;
      const result = diffOpenApi(join(dir, name), join(dir, name));
      expect(result.breaking, name).toEqual([]);
      expect(result.notChecked, name).toEqual([]);
      expect(apiDiffExitCode(result), name).toBe(0);
    }
  });

  it("marks scenarios that touch a changed operation", () => {
    const result = diffOpenApi(fixture("notes-v1.json"), fixture("notes-required.json"), fixture("scenarios"));
    const hit = result.breaking.find((c) => c.kind === "request_field_newly_required");
    expect(hit?.scenarios).toEqual(["create a note"]);
  });

  it("rejects a file it cannot read", () => {
    expect(() => loadOpenApiFile(fixture("missing.json"))).toThrow(/could not read/);
    expect(() => loadOpenApiFile(fixture("bad.json"))).toThrow(/could not read/);
  });
});

describe("api-diff cli", () => {
  it("exits 0 when nothing broke and 1 when a caller would break", () => {
    const ok = cli(["api-diff", "test/fixtures/api-diff/notes-v1.json", "test/fixtures/api-diff/notes-nonbreaking.json"]);
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain("no breaking changes");
    const bad = cli(["api-diff", "test/fixtures/api-diff/notes-v1.json", "test/fixtures/api-diff/notes-removed-op.json", "--json"]);
    expect(bad.status).toBe(1);
    expect(JSON.parse(bad.stdout).breaking[0].kind).toBe("operation_removed");
  });

  it("exits 2 for a file it cannot read", () => {
    const r = cli(["api-diff", "test/fixtures/api-diff/bad.json", "test/fixtures/api-diff/notes-v1.json"]);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("could not read");
  });

  it("lists matching scenarios", () => {
    const r = cli(["api-diff", "test/fixtures/api-diff/notes-v1.json", "test/fixtures/api-diff/notes-required.json", "--scenarios", "test/fixtures/api-diff/scenarios"]);
    expect(r.status).toBe(1);
    expect(r.stdout).toContain("create a note");
    expect(r.stdout).not.toContain("list orders");
  });
});
