import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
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
    const mixed = diffOpenApi(fixture("notes-v1.json"), fixture("notes-v1.yaml"));
    expect(mixed.breaking).toEqual([]);
    expect(mixed.notChecked).toEqual([]);
    expect(apiDiffExitCode(mixed)).toBe(0);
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
    expect(result.notChecked.some((n) => n.reason.includes("maxLength"))).toBe(true);
    expect(result.notChecked.some((n) => n.reason.includes("pattern"))).toBe(true);
    expect(formatApiDiff(result)).toMatch(/not checked .*maxLength/);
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
    const changed = diffOpenApi(fixture("notes-v1.json"), fixture("notes-required.json"));
    expect(apiDiffExitCode(changed)).toBe(1);
    expect(changed.breaking.length).toBeGreaterThan(0);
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

  it("keeps both allOf definitions of the same property and keyword", () => {
    const allofProp = (firstType: string) =>
      writeSpec(
        spec(
          postBody({
            allOf: [{ properties: { id: { type: firstType } } }, { properties: { id: { description: "x" } } }],
          }),
        ),
      );
    expect(diffOpenApi(allofProp("string"), allofProp("integer")).breaking.some((c) => c.kind === "type_changed")).toBe(true);

    const beside = (idType: string) =>
      writeSpec(
        spec(postBody({ allOf: [{ properties: { id: { type: idType } } }], properties: { id: { description: "beside" } } })),
      );
    expect(diffOpenApi(beside("string"), beside("integer")).breaking.some((c) => c.kind === "type_changed")).toBe(true);

    const anyOfParts = (bType: string) =>
      writeSpec(spec(postBody({ allOf: [{ anyOf: [{ type: "string" }] }, { anyOf: [{ type: bType }] }] })));
    expect(apiDiffExitCode(diffOpenApi(anyOfParts("integer"), anyOfParts("boolean")))).toBe(1);
  });

  it("notes media types beside JSON, a missing schema, headers, errors, security, servers and a new success code", () => {
    const base = {
      "/notes": {
        post: {
          security: [{ ApiKey: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {},
              "multipart/form-data": { schema: { type: "object", properties: { file: { type: "string" } } } },
            },
          },
          responses: {
            "200": {
              description: "ok",
              headers: { "X-Rate": { schema: { type: "integer" } } },
              content: {
                "application/json": { schema: { type: "object", properties: { id: { type: "string" } } } },
                "text/event-stream": { schema: { type: "string" } },
              },
            },
            "400": { description: "bad", content: { "application/json": { schema: { type: "object", properties: { error: { type: "string" } } } } } },
          },
        },
      },
    };
    const oldFile = writeSpec({ ...spec(base), servers: [{ url: "/v1" }], security: [{ ApiKey: [] }], components: { securitySchemes: { ApiKey: { type: "apiKey", in: "header", name: "X-Key" } } } });

    const noMultipart = structuredClone(base);
    delete (noMultipart["/notes"].post.requestBody.content as Record<string, unknown>)["multipart/form-data"];
    expect(apiDiffExitCode(diffOpenApi(oldFile, writeSpec({ ...spec(noMultipart), servers: [{ url: "/v1" }], security: [{ ApiKey: [] }], components: { securitySchemes: { ApiKey: { type: "apiKey", in: "header", name: "X-Key" } } } })))).toBe(1);

    const schemaAdded = structuredClone(base);
    (schemaAdded["/notes"].post.requestBody.content as Record<string, unknown>)["application/json"] = {
      schema: { type: "object", required: ["x"], properties: { x: { type: "string" } } },
    };
    expect(apiDiffExitCode(diffOpenApi(oldFile, writeSpec({ ...spec(schemaAdded), servers: [{ url: "/v1" }], security: [{ ApiKey: [] }], components: { securitySchemes: { ApiKey: { type: "apiKey", in: "header", name: "X-Key" } } } })))).toBe(1);

    const noHeader = structuredClone(base);
    delete (noHeader["/notes"].post.responses["200"] as { headers?: unknown }).headers;
    expect(apiDiffExitCode(diffOpenApi(oldFile, writeSpec({ ...spec(noHeader), servers: [{ url: "/v1" }], security: [{ ApiKey: [] }], components: { securitySchemes: { ApiKey: { type: "apiKey", in: "header", name: "X-Key" } } } })))).toBe(1);

    const errorChanged = structuredClone(base);
    errorChanged["/notes"].post.responses["400"].content["application/json"].schema.properties.error = { type: "integer" };
    expect(apiDiffExitCode(diffOpenApi(oldFile, writeSpec({ ...spec(errorChanged), servers: [{ url: "/v1" }], security: [{ ApiKey: [] }], components: { securitySchemes: { ApiKey: { type: "apiKey", in: "header", name: "X-Key" } } } })))).toBe(1);

    expect(apiDiffExitCode(diffOpenApi(oldFile, writeSpec({ ...spec(base), servers: [{ url: "/v2" }], security: [{ ApiKey: [] }], components: { securitySchemes: { ApiKey: { type: "apiKey", in: "header", name: "X-Key" } } } })))).toBe(1);
    expect(apiDiffExitCode(diffOpenApi(oldFile, writeSpec({ ...spec(base), servers: [{ url: "/v1" }], components: { securitySchemes: { ApiKey: { type: "apiKey", in: "header", name: "X-Key" } } } })))).toBe(1);

    const newCode = structuredClone(base);
    (newCode["/notes"].post.responses as Record<string, unknown>)["202"] = { description: "accepted" };
    expect(apiDiffExitCode(diffOpenApi(oldFile, writeSpec({ ...spec(newCode), servers: [{ url: "/v1" }], security: [{ ApiKey: [] }], components: { securitySchemes: { ApiKey: { type: "apiKey", in: "header", name: "X-Key" } } } })))).toBe(1);
  });

  it("treats a default-only response as the success body", () => {
    const doc = (field: string) =>
      writeSpec(
        spec({
          "/notes": {
            get: {
              responses: {
                default: { description: "ok", content: { "application/json": { schema: { type: "object", properties: { [field]: { type: "string" } } } } } },
              },
            },
          },
        }),
      );
    expect(diffOpenApi(doc("id"), doc("name")).breaking.some((c) => c.kind === "success_response_field_removed")).toBe(true);
  });

  it("does not ignore parameter style, explode, allowReserved, content or query-name case", () => {
    const doc = (explode: boolean, queryName: string, plain: boolean) =>
      writeSpec(
        spec({
          "/notes": {
            get: {
              parameters: [
                { name: queryName, in: "query", schema: { type: "string" }, style: "form", explode, allowReserved: false },
                { name: "id", in: "query", schema: { type: "string" } },
                {
                  name: "filter",
                  in: "query",
                  content: plain ? { "text/plain": { schema: { type: "string" } } } : { "text/plain": { schema: { type: "integer" } } },
                },
              ],
              responses: { "200": { description: "ok" } },
            },
          },
        }),
      );
    expect(apiDiffExitCode(diffOpenApi(doc(true, "ID", true), doc(false, "ID", true)))).toBe(1);
    expect(apiDiffExitCode(diffOpenApi(doc(true, "ID", true), doc(true, "Id", true)))).toBe(1);
    expect(apiDiffExitCode(diffOpenApi(doc(true, "ID", true), doc(true, "ID", false)))).toBe(1);
    const removed = writeSpec(
      spec({
        "/notes": {
          get: {
            parameters: [
              { name: "id", in: "query", schema: { type: "string" } },
              { name: "filter", in: "query", content: { "text/plain": { schema: { type: "string" } } } },
            ],
            responses: { "200": { description: "ok" } },
          },
        },
      }),
    );
    expect(diffOpenApi(doc(true, "ID", true), removed).breaking.some((c) => c.field === "query.ID")).toBe(true);
  });

  it("reads $ref siblings on path items and parameters, including 3.0", () => {
    const dir = mkdtempSync(join(tmpdir(), "faultplane-api-diff-"));
    writeFileSync(
      join(dir, "parts.json"),
      JSON.stringify({
        openapi: "3.0.3",
        paths: { "/a": { get: { responses: { "200": { description: "ok" } } }, post: { responses: { "201": { description: "created" } } } } },
      }),
    );
    const oas30 = (withPost: boolean) => {
      const main = join(dir, withPost ? "old.json" : "new.json");
      writeFileSync(
        main,
        JSON.stringify({
          openapi: "3.0.3",
          info: { title: "n", version: "1" },
          paths: { "/a": { $ref: "parts.json#/paths/~1a", ...(withPost ? { post: { responses: { "202": { description: "accepted" } } } } : {}) } },
        }),
      );
      return main;
    };
    expect(apiDiffExitCode(diffOpenApi(oas30(true), oas30(false)))).toBe(1);

    const oas31 = (method: boolean) =>
      writeSpec({
        openapi: "3.1.0",
        info: { title: "n", version: "1" },
        paths: { "/a": { $ref: "#/components/pathItems/A", parameters: [{ name: "q", in: "query", schema: { type: "string" } }] } },
        components: {
          pathItems: { A: method ? { get: { responses: { "200": { description: "ok" } } } } : { post: { responses: { "200": { description: "ok" } } } } },
          parameters: {
            Base: { name: "id", in: "query", schema: { type: "string" } },
            Wrap: { $ref: "#/components/parameters/Base" },
          },
        },
      });
    expect(apiDiffExitCode(diffOpenApi(oas31(true), oas31(false)))).toBe(1);

    const paramDesc = (name: string) =>
      writeSpec({
        openapi: "3.1.0",
        info: { title: "n", version: "1" },
        paths: {
          "/a": {
            get: {
              parameters: [{ $ref: "#/components/parameters/Wrap", description: "keep me" }],
              responses: { "200": { description: "ok" } },
            },
          },
        },
        components: {
          parameters: {
            Base: { name, in: "query", schema: { type: "string" } },
            Wrap: { $ref: "#/components/parameters/Base" },
          },
        },
      });
    expect(diffOpenApi(paramDesc("id"), paramDesc("other")).breaking.some((c) => c.kind === "request_field_removed")).toBe(true);
  });

  it("compares siblings beside a remote $ref and expands YAML merge keys", () => {
    const remote = (maxLength: number) =>
      writeSpec({
        openapi: "3.1.0",
        info: { title: "n", version: "1" },
        paths: {
          "/a": {
            get: {
              responses: {
                "200": { description: "ok", content: { "application/json": { schema: { $ref: "https://example.com/y.json", maxLength } } } },
              },
            },
          },
        },
      });
    expect(apiDiffExitCode(diffOpenApi(remote(50), remote(5)))).toBe(1);

    const dir = mkdtempSync(join(tmpdir(), "faultplane-api-diff-"));
    const yamlDoc = (prop: string) => {
      const file = join(dir, `${prop}.yaml`);
      writeFileSync(
        file,
        [
          "openapi: 3.0.3",
          "info: { title: n, version: '1' }",
          "paths:",
          "  /a:",
          "    get:",
          "      responses:",
          "        '200':",
          "          description: ok",
          "          content:",
          "            application/json:",
          "              schema:",
          "                $ref: '#/components/schemas/Pet'",
          "components:",
          "  schemas:",
          "    Base: &base",
          "      type: object",
          "      required: [" + prop + "]",
          "      properties:",
          "        " + prop + ": { type: string }",
          "    Pet:",
          "      <<: *base",
          "",
        ].join("\n"),
      );
      return file;
    };
    expect(diffOpenApi(yamlDoc("name"), yamlDoc("title")).breaking.some((c) => c.kind === "success_response_field_removed")).toBe(true);
  });

  it("accepts a referenced schema file with no openapi key and a percent-encoded pointer", () => {
    const dir = mkdtempSync(join(tmpdir(), "faultplane-api-diff-"));
    const side = (name: string, type: string) => {
      const folder = mkdtempSync(join(tmpdir(), "faultplane-api-diff-"));
      writeFileSync(join(folder, "Pet.yaml"), `type: object\nproperties:\n  id: { type: ${type} }\n`);
      const file = join(folder, `${name}.json`);
      writeFileSync(
        file,
        JSON.stringify({
          openapi: "3.0.3",
          info: { title: "n", version: "1" },
          paths: {
            "/a/{id}": {
              get: {
                parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
                responses: { "200": { description: "ok", content: { "application/json": { schema: { $ref: "Pet.yaml" } } } } },
              },
            },
          },
        }),
      );
      return file;
    };
    expect(diffOpenApi(side("old", "string"), side("new", "integer")).breaking.some((c) => c.kind === "type_changed")).toBe(true);

    const encoded = (type: string) =>
      writeSpec(
        spec({
          "/a/{id}": {
            get: {
              parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
              responses: { "200": { description: "ok", content: { "application/json": { schema: { $ref: "#/components/schemas/Pet" } } } } },
            },
          },
        }),
      );
    const withSchema = (type: string) => {
      const file = encoded(type);
      const doc = JSON.parse(readFileSync(file, "utf8"));
      doc.components = { schemas: { Pet: { type: "object", properties: { id: { type } } } } };
      doc.paths["/a/{id}"].get.responses["200"].content["application/json"].schema = { $ref: "#/components/schemas/Pet" };
      writeFileSync(file, JSON.stringify(doc));
      const pointer = join(dir, `ptr-${type}.json`);
      const copy = JSON.parse(readFileSync(file, "utf8"));
      copy.paths["/a/{id}"].get.responses["200"].content["application/json"].schema = { $ref: "#/paths/~1a~1%7Bid%7D/get/responses/200/content/application~1json/schema" };
      // keep a local components schema the pointer can miss if undecoded; use the encoded path pointer into this same file after writing components
      writeFileSync(pointer, JSON.stringify(copy));
      return pointer;
    };
    const oldPtr = withSchema("string");
    const newDirFile = withSchema("integer");
    expect(apiDiffExitCode(diffOpenApi(oldPtr, newDirFile))).toBe(1);
  });

  it("does not report a false break when oneOf is added, a readOnly field becomes required, or 200 is rewritten as 2XX", () => {
    const pet = { type: "object", properties: { id: { type: "string" }, title: { type: "string" } } };
    const oldOne = writeSpec(spec(postBody(pet)));
    const newOne = writeSpec(spec(postBody({ oneOf: [pet, { type: "object", properties: { extra: { type: "string" } } }] })));
    const widened = diffOpenApi(oldOne, newOne);
    expect(widened.breaking).toEqual([]);
    expect(widened.notChecked.some((n) => n.reason.includes("oneOf"))).toBe(true);

    const readOnly = (required: boolean) =>
      writeSpec(
        spec(
          postBody({
            type: "object",
            required: required ? ["id"] : [],
            properties: { id: { type: "string", readOnly: true }, title: { type: "string" } },
          }),
        ),
      );
    expect(diffOpenApi(readOnly(false), readOnly(true)).breaking).toEqual([]);

    const coded = (code: string) =>
      writeSpec(
        spec({
          "/notes": {
            get: {
              responses: {
                [code]: { description: "ok", content: { "application/json": { schema: { type: "object", properties: { id: { type: "string" } } } } } },
              },
            },
          },
        }),
      );
    const rewritten = diffOpenApi(coded("200"), coded("2XX"));
    expect(rewritten.breaking).toEqual([]);
  });

  it("finishes an allOf fan-out of 40 schemas that each include the next two", () => {
    const fan = (leaf: string) => {
      const schemas: Record<string, unknown> = {};
      for (let i = 0; i < 40; i++) {
        if (i >= 38) schemas[`S${i}`] = { type: "object", properties: { v: { type: i === 39 ? leaf : "string" } } };
        else schemas[`S${i}`] = { allOf: [{ $ref: `#/components/schemas/S${i + 1}` }, { $ref: `#/components/schemas/S${Math.min(i + 2, 39)}` }] };
      }
      return writeSpec(spec(postBody({ $ref: "#/components/schemas/S0" }), schemas));
    };
    const oldFile = fan("string");
    const started = Date.now();
    expect(apiDiffExitCode(diffOpenApi(oldFile, fan("string")))).toBe(0);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(diffOpenApi(oldFile, fan("integer")).breaking.some((c) => c.kind === "type_changed")).toBe(true);
  });

  it("lists a break in a shared schema for every operation that uses it", () => {
    const get = (id: string) => ({ get: { operationId: id, responses: { "200": { description: "ok", content: { "application/json": { schema: { $ref: "#/components/schemas/Pet" } } } } } } });
    const doc = (properties: Record<string, unknown>) => writeSpec(spec({ "/a": get("getA"), "/b": get("getB") }, { Pet: { type: "object", properties } }));
    const result = diffOpenApi(doc({ id: { type: "string" }, name: { type: "string" } }), doc({ id: { type: "integer" } }));
    expect(result.breaking.map((c) => `${c.operation} ${c.field}`).sort()).toEqual(["GET /a 200.body.id", "GET /a 200.body.name", "GET /b 200.body.id", "GET /b 200.body.name"]);
  });

  describe("harmless changes stay exit 0", () => {
    const op = (schema: string) => ({ get: { responses: { "200": { $ref: `#/components/responses/${schema}` }, "400": { $ref: "#/components/responses/Bad" } } } });
    const document = (openapi: string) => ({
      ...spec({ "/pets": op("Pets") }),
      openapi,
      components: {
        schemas: {
          Pet: { type: "object", required: ["id", "kind"], properties: { id: { type: "string" }, kind: { type: "string", enum: ["cat", "dog"] } } } as Record<string, unknown>,
          Error: { type: "object", required: ["code", "text"], properties: { code: { type: "string", enum: ["a", "b"] }, text: { type: "string" } } } as Record<string, unknown>,
        } as Record<string, Record<string, any>>,
        responses: {
          Pets: { description: "ok", content: { "application/json": { schema: { $ref: "#/components/schemas/Pet" } } } },
          Bad: { description: "bad", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
        } as Record<string, any>,
      },
    });
    type Doc = ReturnType<typeof document>;
    const EDITS: [string, (doc: Doc) => void][] = [
      ["a new operation with its own schema", (doc) => {
        doc.components.schemas.Toy = { type: "object" };
        doc.components.responses.Toys = { description: "ok", content: { "application/json": { schema: { $ref: "#/components/schemas/Toy" } } } };
        (doc as { paths: Record<string, unknown> }).paths["/toys"] = op("Toys");
      }],
      ["a new field in a shared success response", (doc) => void (doc.components.schemas.Pet.properties.age = { type: "integer" })],
      ["required and enum in another order, also in an error body", (doc) => {
        for (const schema of Object.values(doc.components.schemas)) schema.required.reverse();
        doc.components.schemas.Error.properties.code.enum.reverse();
      }],
      ["other words", (doc) => void (doc.components.responses.Bad.description = "worse")],
      ["a patch release of the format", (doc) => void (doc.openapi = doc.openapi.replace(/\d$/, "9"))],
    ];
    for (const version of ["3.0.3", "3.1.0"])
      for (const [name, edit] of EDITS)
        it(`${version}: ${name}`, () => {
          const next = document(version);
          edit(next);
          expect(formatApiDiff(diffOpenApi(writeSpec(document(version)), writeSpec(next)))).toContain("no breaking changes");
        });

    it("still notes a component used only by name, and one that is removed", () => {
      const doc = (key: string, cat: string) =>
        writeSpec({
          ...spec({ "/pets": { get: { security: [{ Key: [] }], responses: { "200": { description: "ok" } } } } }),
          components: { securitySchemes: { Key: { type: "apiKey", in: "header", name: key } }, schemas: cat ? { Cat: { type: cat } } : {} },
        });
      const locations = (next: string) => diffOpenApi(doc("X-Key", "object"), next).notChecked.map((n) => n.location);
      expect(locations(doc("X-Other", "object"))).toEqual(["components.securitySchemes.Key"]);
      expect(locations(doc("X-Key", "string"))).toEqual(["components.schemas.Cat"]);
      expect(locations(doc("X-Key", ""))).toEqual(["components.schemas.Cat"]);
    });
  });

  describe("every mutation of a rich document is reported", () => {
    type Path = (string | number)[];
    const last = (path: Path) => path[path.length - 1];
    const REQUEST_PARTS = ["requestBody", "parameters"];
    /** Used only in a request body, by the 3.0 document. */
    const onRequest = (path: Path) => path.some((key) => REQUEST_PARTS.includes(String(key))) || /^components\/schemas\/(Base|Label)\//.test(path.join("/"));
    const NAME_MAPS = new Set(["properties", "headers", "patternProperties", "dependentRequired", "dependentSchemas", "schemas", "parameters", "responses"]);
    const ANNOTATIONS = ["description", "title", "summary", "example", "examples", "externalDocs", "deprecated", "tags"];
    const HARMLESS: { reason: string; test: (path: Path, kind: "removed" | "changed", before: unknown) => boolean }[] = [
      { reason: "document metadata, or a patch release of the format", test: (path) => path[0] === "info" || path[0] === "openapi" },
      { reason: "a new component that nothing uses", test: (path, kind) => kind === "changed" && path[0] === "components" && path.length === 2 },
      { reason: "the length limit beside the reference stays, so the request only accepts more", test: (path, kind) => kind === "removed" && path.join("/") === "components/pathItems/ItemPath/get/parameters/0/schema/$ref" },
      {
        reason: "annotation or extension",
        test: (path) => path.some((key, i) => (ANNOTATIONS.includes(String(key)) || String(key).startsWith("x-")) && !NAME_MAPS.has(String(path[i - 1] ?? ""))),
      },
      { reason: "a request accepts more when required goes away", test: (path, _kind, before) => last(path) === "required" && before === true && onRequest(path) },
      { reason: "a request accepts more without a type", test: (path, kind) => kind === "removed" && last(path) === "type" && onRequest(path) },
      {
        reason: "properties or items still imply the type",
        test: (path, kind, before) => kind === "removed" && last(path) === "type" && (before === "object" || before === "array"),
      },
      { reason: "a parameter without a schema is a string", test: (path, kind) => kind === "removed" && last(path) === "schema" && path.at(-3) === "parameters" },
      { reason: "a new optional field", test: (path, kind) => kind === "changed" && last(path) === "properties" },
      { reason: "a success response promises more", test: (path, kind, before) => kind === "changed" && last(path) === "required" && Array.isArray(before) && !onRequest(path) },
      {
        reason: "the other allOf part still names the field, so the request only accepts more",
        test: (path, kind) => kind === "removed" && /\/properties\/meta\/allOf\/[01](\/properties(\/id)?)?$/.test(path.join("/")),
      },
    ];

    function mutateValue(value: unknown): unknown {
      if (typeof value === "string") return `${value}_changed`;
      if (typeof value === "number") return value + 1;
      if (typeof value === "boolean") return !value;
      if (value === null) return "changed";
      if (Array.isArray(value)) return [...value, "changed"];
      if (value && typeof value === "object") return { ...(value as object), _changed: true };
      return "changed";
    }

    function walk(node: unknown, path: (string | number)[], visit: (path: (string | number)[]) => void): void {
      if (Array.isArray(node)) {
        node.forEach((item, i) => {
          visit([...path, i]);
          walk(item, [...path, i], visit);
        });
      } else if (node && typeof node === "object") {
        for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
          visit([...path, key]);
          walk(value, [...path, key], visit);
        }
      }
    }

    function apply(doc: unknown, path: (string | number)[], kind: "removed" | "changed"): { copy: unknown; before: unknown } {
      const copy = structuredClone(doc);
      let current: unknown = copy;
      for (let i = 0; i < path.length - 1; i++) current = (current as Record<string, unknown> | unknown[])[path[i] as never];
      const key = last(path);
      if (Array.isArray(current)) {
        const idx = Number(key);
        const before = current[idx];
        if (kind === "removed") current.splice(idx, 1);
        else current[idx] = mutateValue(before);
        return { copy, before };
      }
      const obj = current as Record<string, unknown>;
      const before = obj[String(key)];
      if (kind === "removed") delete obj[String(key)];
      else obj[String(key)] = mutateValue(before);
      return { copy, before };
    }

    function checkDoc(name: string): void {
      const original = JSON.parse(readFileSync(fixture(name), "utf8"));
      const oldFile = writeSpec(original);
      expect(apiDiffExitCode(diffOpenApi(oldFile, oldFile)), `${name} self`).toBe(0);
      const clean: string[] = [];
      walk(original, [], (path) => {
        for (const kind of ["removed", "changed"] as const) {
          const { copy, before } = apply(original, path, kind);
          let code = 1;
          try {
            code = apiDiffExitCode(diffOpenApi(oldFile, writeSpec(copy)));
          } catch {
            code = 2;
          }
          if (code === 0 && !HARMLESS.some((rule) => rule.test(path, kind, before))) clean.push(`${kind} ${path.join(" > ")}`);
        }
      });
      expect(clean, clean.join("\n")).toEqual([]);
    }

    it("reports every change to the 3.0 rich document except the harmless list", () => {
      checkDoc("rich-3.0.json");
    });

    it("reports every change to the 3.1 rich document except the harmless list", () => {
      checkDoc("rich-3.1.json");
    });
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
