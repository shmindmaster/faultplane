import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, relative, resolve } from "node:path";
import { parse } from "yaml";
import { loadScenarios, type LoadedScenario } from "./scenario.js";
import { isPlainObject } from "./util.js";

const METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace", "query"] as const;
const METHOD_SET = new Set<string>(METHODS);

/** Texts and samples that change nothing for a caller. */
const ANNOTATIONS = new Set(["description", "title", "summary", "example", "examples", "externalDocs", "deprecated", "tags"]);

/** Keys whose children are names, so `title` or `x-id` there is a real field or header. */
const NAME_MAPS = new Set([
  "properties",
  "patternProperties",
  "dependentSchemas",
  "dependentRequired",
  "$defs",
  "definitions",
  "paths",
  "webhooks",
  "callbacks",
  "content",
  "headers",
  "encoding",
  "links",
  "schemas",
  "responses",
  "parameters",
  "examples",
  "requestBodies",
  "securitySchemes",
  "pathItems",
  "additionalOperations",
  "mapping",
]);

const SCHEMA_HANDLED = new Set(["$ref", "allOf", "type", "properties", "required", "items", "enum"]);
const PARAM_HANDLED = new Set(["name", "in", "required", "schema", "content", "type", "enum", "items"]);
const BODY_HANDLED = new Set(["required", "content"]);
const RESPONSE_HANDLED = new Set(["content"]);
const OPERATION_HANDLED = new Set(["parameters", "requestBody", "responses", "callbacks"]);
const PATH_HANDLED = new Set(["$ref", "parameters", "summary", "description", ...METHODS, "additionalOperations"]);
const ROOT_HANDLED = new Set(["openapi", "info", "paths", "webhooks", "components"]);

/** Lists whose order means nothing. */
const UNORDERED = new Set(["required", "enum", "type"]);

/** Where mergeAllOf keeps remote parts and clashing keyword values. */
const REMOTE_PART = "$faultplaneRemote";
const CLASH = "$faultplaneClash";

export class ApiDiffError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApiDiffError";
  }
}

export type BreakingKind =
  | "operation_removed"
  | "request_field_newly_required"
  | "request_field_removed"
  | "request_enum_value_removed"
  | "request_enum_constrained"
  | "type_changed"
  | "success_response_field_removed"
  | "success_response_field_made_optional";

export interface ApiChange {
  kind: BreakingKind;
  operation: string;
  field?: string;
  detail: string;
  scenarios: string[];
}

export interface NotChecked {
  operation?: string;
  location: string;
  reason: string;
}

export interface ApiDiffResult {
  oldFile: string;
  newFile: string;
  breaking: ApiChange[];
  notChecked: NotChecked[];
}

interface LoadedDoc {
  file: string;
  doc: Record<string, unknown>;
}

interface Store {
  docs: Map<string, LoadedDoc>;
  merged: Map<string, Held>;
  resolved: Map<string, Held>;
  follows: Map<string, Followed>;
}

interface Held {
  file: string;
  node: unknown;
  id: string;
}

interface Followed {
  held: Held;
  remote?: string;
  cycle?: boolean;
  layers: Record<string, unknown>[];
  layerFiles: string[];
}

interface ParamView {
  name: string;
  in: string;
  required: boolean;
  schema: Held;
  raw: Record<string, unknown>;
  file: string;
  content?: unknown;
}

interface ResponseView {
  code: string;
  schema?: Held;
  content?: unknown;
  file?: string;
  raw?: Record<string, unknown>;
}

interface OperationView {
  key: string;
  display: string;
  method: string;
  path: string;
  operationId?: string;
  parameters: ParamView[];
  requestBody?: { required: boolean; schema?: Held; content?: unknown; file?: string; raw?: Record<string, unknown> };
  success: ResponseView[];
  otherResponses: ResponseView[];
  callbacks?: unknown;
  file: string;
  unread: string[];
  raw: Record<string, unknown>;
  item: Record<string, unknown>;
  itemFile: string;
}

interface DiffCtx {
  store: Store;
  operation: string;
  breaking: ApiChange[];
  notChecked: NotChecked[];
  compared: Set<string>;
  visiting: Set<string>;
  /** Pairs already found the same or different, for the whole run. */
  settled: Map<string, boolean>;
}

type TypeInfo = { any: true } | { any: false; types: Set<string> };

let inlineSeq = 0;
const inlineIds = new WeakMap<object, string>();

function failRead(file: string, message: string): never {
  throw new ApiDiffError(`could not read ${file}: ${message}`);
}

function parseFile(file: string, requireOpenApi: boolean): LoadedDoc {
  const abs = resolve(file);
  if (!existsSync(abs)) failRead(file, "no such file");
  let text: string;
  try {
    text = readFileSync(abs, "utf8");
  } catch (err) {
    failRead(file, (err as Error).message);
  }
  const ext = extname(abs).toLowerCase();
  let parsed: unknown;
  try {
    if (ext === ".yaml" || ext === ".yml") parsed = parse(text, { merge: true });
    else if (ext === ".json" || text.trimStart().startsWith("{") || text.trimStart().startsWith("[")) parsed = JSON.parse(text);
    else parsed = parse(text, { merge: true });
  } catch (err) {
    failRead(file, (err as Error).message);
  }
  if (!isPlainObject(parsed)) failRead(file, requireOpenApi ? "OpenAPI document must be an object" : "referenced document must be an object");
  if (requireOpenApi) {
    const version = parsed.openapi;
    if (typeof version !== "string" || !version.startsWith("3.")) failRead(file, "expected an OpenAPI 3 document");
  }
  return { file: abs, doc: parsed };
}

export function loadOpenApiFile(file: string): LoadedDoc {
  return parseFile(file, true);
}

function decodePointer(token: string): string {
  let decoded = token;
  try {
    decoded = decodeURIComponent(token);
  } catch {
    decoded = token;
  }
  return decoded.replace(/~1/g, "/").replace(/~0/g, "~");
}

function getPointer(doc: unknown, pointer: string): unknown {
  if (pointer === "" || pointer === "/") return doc;
  if (!pointer.startsWith("/")) return undefined;
  let current: unknown = doc;
  for (const raw of pointer.slice(1).split("/")) {
    const key = decodePointer(raw);
    if (Array.isArray(current) && /^\d+$/.test(key)) current = current[Number(key)];
    else if (isPlainObject(current)) current = current[key];
    else return undefined;
  }
  return current;
}

function isRemoteRef(ref: string): boolean {
  return /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(ref) || ref.startsWith("//");
}

function inlineId(file: string, node: object): string {
  let id = inlineIds.get(node);
  if (!id) {
    id = `${file}#inline:${++inlineSeq}`;
    inlineIds.set(node, id);
  }
  return id;
}

function hold(file: string, node: unknown, pointer?: string): Held {
  if (pointer) return { file, node, id: `${file}#${pointer}` };
  if (node !== null && typeof node === "object") return { file, node, id: inlineId(file, node) };
  return { file, node, id: `${file}#prim:${String(node)}` };
}

function loadCached(store: Store, file: string, requireOpenApi: boolean): LoadedDoc {
  const abs = resolve(file);
  const hit = store.docs.get(abs);
  if (hit) return hit;
  const loaded = parseFile(abs, requireOpenApi);
  store.docs.set(abs, loaded);
  return loaded;
}

function note(ctx: DiffCtx, item: NotChecked): void {
  if (!ctx.notChecked.some((n) => n.operation === item.operation && n.location === item.location && n.reason === item.reason)) ctx.notChecked.push(item);
}

function change(kind: BreakingKind, operation: string, detail: string, field?: string): ApiChange {
  return { kind, operation, field, detail, scenarios: [] };
}

function isAnnotation(key: string): boolean {
  return ANNOTATIONS.has(key) || key.startsWith("x-");
}

function stable(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!isPlainObject(value)) return value;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value).sort()) out[key] = sortValue(value[key]);
  return out;
}

/**
 * True when both nodes mean the same after following every local $ref. A plain text
 * comparison would call two references equal while the schemas behind them differ.
 */
function same(ctx: DiffCtx, left: Held, right: Held, named = false): boolean {
  const assumed = new Set<string>();
  const equal = sameHeld(ctx, left, right, assumed, named);
  if (equal) for (const pair of assumed) ctx.settled.set(pair, true);
  return equal;
}

function sameHeld(ctx: DiffCtx, left: Held, right: Held, assumed: Set<string>, named: boolean): boolean {
  const a = follow(ctx.store, left, new Set());
  const b = follow(ctx.store, right, new Set());
  if (a.remote || b.remote) {
    if (a.remote !== b.remote) return false;
    if (!sameNode(ctx, hold(left.file, left.node), hold(right.file, right.node), assumed, named, true)) return false;
    return sameFlatLayers(ctx, a, b, assumed);
  }
  if (!sameNode(ctx, a.held, b.held, assumed, named, false)) return false;
  return sameFlatLayers(ctx, a, b, assumed);
}

function flattenLayers(followed: Followed): { file: string; node: Record<string, unknown> } {
  const node: Record<string, unknown> = {};
  let file = followed.held.file;
  for (let i = 0; i < followed.layers.length; i++) {
    file = followed.layerFiles[i];
    Object.assign(node, followed.layers[i]);
  }
  return { file, node };
}

function sameFlatLayers(ctx: DiffCtx, a: Followed, b: Followed, assumed: Set<string>): boolean {
  const left = flattenLayers(a);
  const right = flattenLayers(b);
  return sameNode(ctx, hold(left.file, left.node), hold(right.file, right.node), assumed, false, false);
}

function sameNode(ctx: DiffCtx, left: Held, right: Held, assumed: Set<string>, named: boolean, skipRefFollow: boolean): boolean {
  const x = left.node;
  const y = right.node;
  if (x === null || y === null || typeof x !== "object" || typeof y !== "object") return x === y;
  const pair = `${left.id}|${right.id}|${named}|${skipRefFollow}`;
  const known = ctx.settled.get(pair);
  if (known !== undefined) return known;
  if (assumed.has(pair)) return true;
  assumed.add(pair);
  const child = (v: unknown, w: unknown, names: boolean) =>
    skipRefFollow
      ? sameNode(ctx, hold(left.file, v), hold(right.file, w), assumed, names, true)
      : sameHeld(ctx, hold(left.file, v), hold(right.file, w), assumed, names);
  const equal = sameParts(x, y, named, child);
  if (!equal) ctx.settled.set(pair, false);
  return equal;
}

function sameParts(x: object, y: object, named: boolean, child: (v: unknown, w: unknown, names: boolean) => boolean): boolean {
  if (Array.isArray(x) || Array.isArray(y)) {
    return Array.isArray(x) && Array.isArray(y) && x.length === y.length && x.every((v, i) => child(v, y[i], false));
  }
  const l = x as Record<string, unknown>;
  const m = y as Record<string, unknown>;
  const counts = (key: string) => named || !isAnnotation(key);
  const keys = new Set([...Object.keys(l), ...Object.keys(m)].filter(counts));
  for (const key of keys) {
    if (l[key] === undefined || m[key] === undefined) {
      if (l[key] !== m[key]) return false;
    } else if (!named && UNORDERED.has(key) && Array.isArray(l[key]) && Array.isArray(m[key])) {
      if (stable(l[key].map(stable).sort()) !== stable(m[key].map(stable).sort())) return false;
    } else if (!child(l[key], m[key], named ? false : NAME_MAPS.has(key))) return false;
  }
  return true;
}

const rebased = new WeakMap<object, Map<string, unknown>>();

/** Copies a node for use in another file, with its local references pointing back to its own. */
function rebase(node: unknown, from: string, to: string): unknown {
  if (from === to || node === null || typeof node !== "object") return node;
  const key = `${from}|${to}`;
  const known = rebased.get(node)?.get(key);
  if (known) return known;
  const move = (k: string, v: unknown): unknown => {
    if (k !== "$ref" || typeof v !== "string" || isRemoteRef(v)) return rebase(v, from, to);
    const [file, pointer] = v.split("#", 2);
    const target = file ? resolve(dirname(from), file) : from;
    return `${relative(dirname(to), target).replaceAll("\\", "/")}${pointer === undefined ? "" : `#${pointer}`}`;
  };
  const copy = Array.isArray(node) ? node.map((v) => rebase(v, from, to)) : Object.fromEntries(Object.entries(node).map(([k, v]) => [k, move(k, v)]));
  if (!rebased.has(node)) rebased.set(node, new Map());
  rebased.get(node)!.set(key, copy);
  return copy;
}

function withoutRef(node: Record<string, unknown>): Record<string, unknown> {
  const { $ref: _ref, ...siblings } = node;
  return siblings;
}

function follow(store: Store, held: Held, seen: Set<string>): Followed {
  if (seen.size === 0) {
    const cached = store.follows.get(held.id);
    if (cached) return cached;
  }
  const startedEmpty = seen.size === 0;
  let current = held;
  const layers: Record<string, unknown>[] = [];
  const layerFiles: string[] = [];
  while (isPlainObject(current.node) && typeof current.node.$ref === "string") {
    const ref = current.node.$ref;
    const siblings = withoutRef(current.node);
    if (Object.keys(siblings).length) {
      layers.push(siblings);
      layerFiles.push(current.file);
    }
    if (isRemoteRef(ref)) {
      const remote = { held: current, remote: ref, layers, layerFiles };
      if (startedEmpty) store.follows.set(held.id, remote);
      return remote;
    }
    const hash = ref.indexOf("#");
    const filePart = hash === -1 ? ref : ref.slice(0, hash);
    const pointer = hash === -1 ? "" : ref.slice(hash + 1);
    const targetFile = filePart ? resolve(dirname(current.file), filePart) : current.file;
    const normalized = pointer.startsWith("/") || pointer === "" ? pointer : `/${pointer}`;
    const key = `${targetFile}#${normalized}`;
    let loaded: LoadedDoc;
    try {
      loaded = loadCached(store, targetFile, false);
    } catch (err) {
      failRead(targetFile, err instanceof ApiDiffError ? err.message.replace(/^could not read [^:]+: /, "") : (err as Error).message);
    }
    const target = getPointer(loaded.doc, normalized);
    if (target === undefined) failRead(current.file, `unresolved $ref ${ref}`);
    if (seen.has(key)) {
      const cycle = { held: hold(loaded.file, target, normalized), cycle: true, layers, layerFiles };
      if (startedEmpty) store.follows.set(held.id, cycle);
      return cycle;
    }
    seen.add(key);
    current = hold(loaded.file, target, normalized);
  }
  const result = { held: current, layers, layerFiles };
  if (startedEmpty) store.follows.set(held.id, result);
  return result;
}

function overlayLayers(store: Store, followed: Followed): Held {
  if (!followed.layers.length) return followed.held;
  let node = followed.held.node;
  let file = followed.held.file;
  for (let i = 0; i < followed.layers.length; i++) {
    const extra = rebase(followed.layers[i], followed.layerFiles[i], file);
    if (isPlainObject(node) && isPlainObject(extra)) node = { ...node, ...extra };
    else node = extra;
  }
  return hold(file, node);
}

function resolveSchemaHeld(store: Store, held: Held): Held {
  const cached = store.resolved.get(held.id);
  if (cached) return cached;
  const followed = follow(store, held, new Set());
  let result = followed.held;
  if (!followed.remote && followed.layers.length) {
    const parts = [followed.held.node, ...followed.layers.map((layer, i) => rebase(layer, followed.layerFiles[i], followed.held.file))];
    result = hold(followed.held.file, { allOf: parts });
  }
  store.resolved.set(held.id, result);
  return result;
}

function resolveObject(store: Store, file: string, node: unknown): { file: string; node: unknown; remote?: string; layers: Record<string, unknown>[] } {
  const followed = follow(store, hold(file, node), new Set());
  if (followed.remote) return { file, node, remote: followed.remote, layers: followed.layers };
  const overlaid = overlayLayers(store, followed);
  return { file: overlaid.file, node: overlaid.node, layers: followed.layers };
}

function typeInfo(schema: unknown): TypeInfo {
  if (schema === true || schema === undefined || schema === null) return { any: true };
  if (schema === false) return { any: false, types: new Set() };
  if (!isPlainObject(schema)) return { any: true };
  const nullable = schema.nullable === true;
  let types: string[] | undefined;
  if (Array.isArray(schema.type)) types = schema.type.map(String);
  else if (typeof schema.type === "string") types = [schema.type];
  else if (schema.properties || schema.required || schema.additionalProperties !== undefined) types = ["object"];
  else if (schema.items !== undefined) types = ["array"];
  else if (Array.isArray(schema.enum) && schema.enum.length) {
    const sample = schema.enum[0];
    types = [typeof sample === "number" ? (Number.isInteger(sample) ? "integer" : "number") : typeof sample === "boolean" ? "boolean" : "string"];
  }
  if (!types) return { any: true };
  if (nullable && !types.includes("null")) types = [...types, "null"];
  return { any: false, types: new Set(types) };
}

function typeAccepts(accepted: TypeInfo, valueType: string): boolean {
  if (accepted.any) return true;
  if (accepted.types.has(valueType)) return true;
  return valueType === "integer" && accepted.types.has("number");
}

function typeLabel(info: TypeInfo): string {
  if (info.any) return "any";
  return [...info.types].sort().join("|") || "never";
}

function requestTypeBreaks(oldT: TypeInfo, newT: TypeInfo): boolean {
  if (newT.any) return false;
  if (oldT.any) return true;
  for (const t of oldT.types) if (!typeAccepts(newT, t)) return true;
  return false;
}

function responseTypeBreaks(oldT: TypeInfo, newT: TypeInfo): boolean {
  if (oldT.any) return false;
  if (newT.any) return true;
  for (const t of newT.types) if (!typeAccepts(oldT, t)) return true;
  return false;
}

function intersectTypes(values: unknown[]): unknown {
  const infos = values.map((value) => typeInfo({ type: value })).filter((info) => !info.any) as { any: false; types: Set<string> }[];
  if (!infos.length) return undefined;
  let acc = infos[0].types;
  for (const info of infos.slice(1)) {
    const next = new Set<string>();
    for (const t of acc) {
      if (info.types.has(t)) next.add(t);
      else if (t === "number" && info.types.has("integer")) next.add("integer");
      else if (t === "integer" && info.types.has("number")) next.add("integer");
    }
    acc = next;
  }
  if (acc.size === 1) return [...acc][0];
  return [...acc];
}

function intersectEnums(values: unknown[]): unknown {
  const lists = values.filter((value): value is unknown[] => Array.isArray(value));
  if (!lists.length) return undefined;
  let acc = lists[0];
  for (const list of lists.slice(1)) {
    const set = new Set(list.map((v) => JSON.stringify(v)));
    acc = acc.filter((v) => set.has(JSON.stringify(v)));
  }
  return acc;
}

function valuesAgree(values: unknown[]): boolean {
  if (values.length <= 1) return true;
  const first = stable(values[0]);
  return values.every((value) => stable(value) === first);
}

function mergeAllOf(store: Store, held: Held, active: Set<string> = new Set()): Held {
  const cachedHeld = store.merged.get(held.id);
  if (cachedHeld) return cachedHeld;
  const resolved = resolveSchemaHeld(store, held);
  const followed = follow(store, resolved, new Set());
  if (followed.remote || followed.cycle || !isPlainObject(followed.held.node) || !Array.isArray(followed.held.node.allOf)) {
    const plain = followed.remote ? followed.held : resolveSchemaHeld(store, held);
    store.merged.set(held.id, plain);
    return plain;
  }
  const memoKey = followed.held.id;
  const cached = store.merged.get(memoKey);
  if (cached) {
    store.merged.set(held.id, cached);
    return cached;
  }
  if (active.has(memoKey) || active.has(held.id)) return hold(followed.held.file, {});
  const within = new Set(active).add(memoKey).add(held.id);

  const schema = followed.held.node;
  const self: Record<string, unknown> = { ...schema };
  delete self.allOf;
  const parts: { file: string; node: Record<string, unknown> }[] = [];
  if (Object.keys(self).length) parts.push({ file: followed.held.file, node: self });
  const remotes: string[] = [];
  for (const part of followed.held.node.allOf) {
    const partHeld = mergeAllOf(store, hold(followed.held.file, part), within);
    if (partHeld.node === true || partHeld.node === false) {
      parts.push({ file: partHeld.file, node: partHeld.node === true ? {} : { not: {} } });
      continue;
    }
    if (!isPlainObject(partHeld.node)) {
      remotes.push(`allOf part ${stable(partHeld.node)}`);
      continue;
    }
    if (typeof partHeld.node.$ref === "string" && isRemoteRef(partHeld.node.$ref)) {
      remotes.push(partHeld.node.$ref);
      const siblings = withoutRef(partHeld.node);
      if (Object.keys(siblings).length) parts.push({ file: partHeld.file, node: siblings });
      continue;
    }
    parts.push({ file: partHeld.file, node: rebase(partHeld.node, partHeld.file, followed.held.file) as Record<string, unknown> });
  }

  const merged: Record<string, unknown> = {};
  const props = new Map<string, unknown[]>();
  const required = new Set<string>();
  const bag = new Map<string, unknown[]>();
  for (const part of parts) {
    if (isPlainObject(part.node.properties)) {
      for (const [name, schemaNode] of Object.entries(part.node.properties)) {
        const list = props.get(name) ?? [];
        list.push(schemaNode);
        props.set(name, list);
      }
    }
    if (Array.isArray(part.node.required)) for (const r of part.node.required) required.add(String(r));
    if (Array.isArray(part.node[REMOTE_PART])) remotes.push(...(part.node[REMOTE_PART] as string[]));
    for (const [key, value] of Object.entries(part.node)) {
      if (key === "properties" || key === "required" || key === "allOf" || key === REMOTE_PART || isAnnotation(key)) continue;
      const list = bag.get(key) ?? [];
      list.push(value);
      bag.set(key, list);
    }
  }
  if (props.size) {
    const properties: Record<string, unknown> = {};
    for (const [name, defs] of props) properties[name] = defs.length === 1 ? defs[0] : { allOf: defs };
    merged.properties = properties;
  }
  if (required.size) merged.required = [...required];
  if (bag.has("type")) merged.type = intersectTypes(bag.get("type")!);
  if (bag.has("enum")) merged.enum = intersectEnums(bag.get("enum")!);
  if (bag.has("items")) {
    const items = bag.get("items")!;
    merged.items = items.length === 1 ? items[0] : { allOf: items };
  }
  if (bag.has("nullable") && bag.get("nullable")!.some((v) => v === true)) merged.nullable = true;
  const clash: Record<string, unknown> = {};
  for (const [key, values] of bag) {
    if (key === "type" || key === "enum" || key === "items" || key === "nullable") {
      if (!valuesAgree(values) && key !== "type" && key !== "enum" && key !== "items") clash[key] = values;
      continue;
    }
    if (valuesAgree(values)) merged[key] = values[0];
    else clash[key] = values;
  }
  if (Object.keys(clash).length) merged[CLASH] = clash;
  if (remotes.length) merged[REMOTE_PART] = remotes;
  const result = hold(followed.held.file, merged, `${memoKey}|merged`);
  store.merged.set(memoKey, result);
  store.merged.set(held.id, result);
  return result;
}

function enumList(schema: unknown): string[] | undefined {
  if (!isPlainObject(schema) || !Array.isArray(schema.enum)) return undefined;
  return schema.enum.map((v) => JSON.stringify(v)).sort();
}

function jsonMediaEntries(content: unknown): [string, Record<string, unknown>][] {
  if (!isPlainObject(content)) return [];
  const out: [string, Record<string, unknown>][] = [];
  for (const [type, media] of Object.entries(content)) {
    if ((type === "application/json" || type.startsWith("application/json;")) && isPlainObject(media)) out.push([type, media]);
  }
  return out;
}

function jsonContent(content: unknown): unknown {
  const entries = jsonMediaEntries(content);
  if (!entries.length) return undefined;
  const schema = entries[0][1].schema;
  return schema === undefined ? {} : schema;
}

function pathTemplateKey(path: string): string {
  return path.replace(/\{[^}]+\}/g, "{}");
}

function pathParamNames(path: string): string[] {
  return [...path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
}

function isSuccessCode(code: string): boolean {
  return code === "2XX" || code === "2xx" || /^2\d\d$/.test(code);
}

function successCodes(responses: unknown): string[] {
  if (!isPlainObject(responses)) return [];
  const codes = Object.keys(responses).filter(isSuccessCode).sort();
  if (!codes.length && responses.default !== undefined) return ["default"];
  return codes;
}

function schemaHeld(file: string, schema: unknown): Held | undefined {
  if (schema === undefined) return undefined;
  return hold(file, schema);
}

function flagOf(store: Store, file: string, schema: unknown, flag: "readOnly" | "writeOnly", seen: Set<string> = new Set()): boolean {
  if (schema === undefined) return false;
  const held = resolveSchemaHeld(store, hold(file, schema));
  if (seen.has(held.id)) return false;
  seen.add(held.id);
  const followed = follow(store, held, new Set());
  if (followed.remote || !isPlainObject(followed.held.node)) return false;
  if (followed.held.node[flag] === true) return true;
  if (Array.isArray(followed.held.node.allOf)) {
    return followed.held.node.allOf.some((part) => flagOf(store, followed.held.file, part, flag, seen));
  }
  return false;
}

function readParameters(store: Store, file: string, params: unknown, into: ParamView[], unread: string[]): void {
  if (!Array.isArray(params)) return;
  for (const raw of params) {
    const resolved = resolveObject(store, file, raw);
    if (resolved.remote) unread.push(`parameters: ${resolved.remote}`);
    if (resolved.remote) continue;
    if (!isPlainObject(resolved.node) || typeof resolved.node.name !== "string" || typeof resolved.node.in !== "string") {
      unread.push(`parameters: unreadable entry`);
      continue;
    }
    const schemaNode =
      resolved.node.schema ??
      (resolved.node.content !== undefined ? (jsonContent(resolved.node.content) ?? {}) : { type: resolved.node.type, enum: resolved.node.enum, items: resolved.node.items });
    const view: ParamView = {
      name: resolved.node.name,
      in: resolved.node.in,
      required: resolved.node.in === "path" ? true : resolved.node.required === true,
      schema: schemaHeld(resolved.file, schemaNode ?? { type: "string" })!,
      raw: resolved.node,
      file: resolved.file,
      content: resolved.node.content,
    };
    const idx = into.findIndex((p) => p.in === view.in && (view.in === "header" ? p.name.toLowerCase() === view.name.toLowerCase() : p.name === view.name));
    if (idx >= 0) into[idx] = view;
    else into.push(view);
  }
}

function readResponse(store: Store, file: string, code: string, raw: unknown, unread: string[]): ResponseView {
  const respResolved = resolveObject(store, file, raw);
  if (respResolved.remote) unread.push(`responses.${code}: ${respResolved.remote}`);
  if (respResolved.remote || !isPlainObject(respResolved.node)) return { code };
  const schema = jsonContent(respResolved.node.content);
  return {
    code,
    schema: schema !== undefined ? schemaHeld(respResolved.file, schema) : undefined,
    content: respResolved.node.content,
    file: respResolved.file,
    raw: respResolved.node,
  };
}

function operationMethods(item: Record<string, unknown>): string[] {
  const methods: string[] = METHODS.filter((method) => item[method] !== undefined);
  if (isPlainObject(item.additionalOperations)) {
    for (const method of Object.keys(item.additionalOperations)) methods.push(method);
  }
  return methods;
}

function readOperations(store: Store, loaded: LoadedDoc, unreadPaths: string[]): OperationView[] {
  const ops: OperationView[] = [];
  const paths = loaded.doc.paths;
  if (paths !== undefined && !isPlainObject(paths)) failRead(loaded.file, "paths must be an object");
  if (!isPlainObject(paths)) return ops;
  for (const [path, itemRaw] of Object.entries(paths)) {
    const itemResolved = resolveObject(store, loaded.file, itemRaw);
    if (itemResolved.remote) unreadPaths.push(`${path}: ${itemResolved.remote}`);
    if (itemResolved.remote) continue;
    if (!isPlainObject(itemResolved.node)) {
      unreadPaths.push(`${path}: unreadable path item`);
      continue;
    }
    const item = itemResolved.node;
    for (const method of operationMethods(item)) {
      const opRaw = METHOD_SET.has(method) ? item[method] : isPlainObject(item.additionalOperations) ? item.additionalOperations[method] : undefined;
      if (opRaw === undefined) continue;
      const opResolved = resolveObject(store, itemResolved.file, opRaw);
      if (opResolved.remote) unreadPaths.push(`${method.toUpperCase()} ${path}: ${opResolved.remote}`);
      if (opResolved.remote || !isPlainObject(opResolved.node)) continue;
      const op = opResolved.node;
      const parameters: ParamView[] = [];
      const unread: string[] = [];
      readParameters(store, itemResolved.file, item.parameters, parameters, unread);
      readParameters(store, opResolved.file, op.parameters, parameters, unread);
      let requestBody: OperationView["requestBody"];
      if (op.requestBody !== undefined) {
        const bodyResolved = resolveObject(store, opResolved.file, op.requestBody);
        if (!bodyResolved.remote && isPlainObject(bodyResolved.node)) {
          const schema = jsonContent(bodyResolved.node.content);
          requestBody = {
            required: bodyResolved.node.required === true,
            schema: schema !== undefined ? schemaHeld(bodyResolved.file, schema) : undefined,
            content: bodyResolved.node.content,
            file: bodyResolved.file,
            raw: bodyResolved.node,
          };
        } else {
          if (bodyResolved.remote) unread.push(`requestBody: ${bodyResolved.remote}`);
          requestBody = { required: false, content: undefined };
        }
      }
      const success: ResponseView[] = [];
      const otherResponses: ResponseView[] = [];
      if (isPlainObject(op.responses)) {
        const successSet = new Set(successCodes(op.responses));
        for (const code of Object.keys(op.responses)) {
          const view = readResponse(store, opResolved.file, code, op.responses[code], unread);
          if (successSet.has(code)) success.push(view);
          else otherResponses.push(view);
        }
      }
      ops.push({
        key: `${method.toUpperCase()} ${pathTemplateKey(path)}`,
        display: `${method.toUpperCase()} ${path}`,
        method: method.toUpperCase(),
        path,
        operationId: typeof op.operationId === "string" ? op.operationId : undefined,
        parameters,
        requestBody,
        success,
        otherResponses,
        callbacks: op.callbacks,
        file: opResolved.file,
        unread,
        raw: op,
        item,
        itemFile: itemResolved.file,
      });
    }
  }
  return ops;
}

function noteKey(ctx: DiffCtx, location: string, key: string): void {
  note(ctx, { operation: ctx.operation || undefined, location: `${location}.${key}`.replace(/^\./, ""), reason: `${key} changed and is not checked` });
}

function noteDifferingKeys(
  ctx: DiffCtx,
  location: string,
  oldObj: unknown,
  newObj: unknown,
  oldFile: string,
  newFile: string,
  handled: Set<string>,
): void {
  const left = isPlainObject(oldObj) ? oldObj : {};
  const right = isPlainObject(newObj) ? newObj : {};
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of keys) {
    if (handled.has(key) || isAnnotation(key) || key === CLASH || key === REMOTE_PART) continue;
    if (!same(ctx, hold(oldFile, left[key]), hold(newFile, right[key]), NAME_MAPS.has(key))) noteKey(ctx, location, key);
  }
}

function compareUncheckedKeywords(ctx: DiffCtx, path: string, oldHeld: Held, newHeld: Held): void {
  const oldObj = isPlainObject(oldHeld.node) ? oldHeld.node : {};
  const newObj = isPlainObject(newHeld.node) ? newHeld.node : {};
  if (stable(oldObj[REMOTE_PART]) !== stable(newObj[REMOTE_PART])) {
    note(ctx, { operation: ctx.operation, location: path, reason: `remote $ref in allOf of ${path} not checked` });
  }
  if (!same(ctx, hold(oldHeld.file, oldObj[CLASH]), hold(newHeld.file, newObj[CLASH]))) {
    note(ctx, { operation: ctx.operation, location: path, reason: `allOf clash at ${path} changed and is not checked` });
  }
  noteDifferingKeys(ctx, path, oldObj, newObj, oldHeld.file, newHeld.file, SCHEMA_HANDLED);
}

function compareContent(ctx: DiffCtx, location: string, oldContent: unknown, newContent: unknown, oldFile: string, newFile: string): void {
  const oldMap = isPlainObject(oldContent) ? oldContent : {};
  const newMap = isPlainObject(newContent) ? newContent : {};
  const types = new Set([...Object.keys(oldMap), ...Object.keys(newMap)]);
  for (const type of types) {
    const json = type === "application/json" || type.startsWith("application/json;");
    if (json) {
      const oldMedia = isPlainObject(oldMap[type]) ? oldMap[type] : undefined;
      const newMedia = isPlainObject(newMap[type]) ? newMap[type] : undefined;
      if ((oldMedia === undefined) !== (newMedia === undefined)) {
        note(ctx, { operation: ctx.operation, location: `${location}.${type}`, reason: `content type ${type} changed and is not checked` });
        continue;
      }
      if (oldMedia && newMedia) noteDifferingKeys(ctx, `${location}.${type}`, oldMedia, newMedia, oldFile, newFile, new Set(["schema"]));
      continue;
    }
    if (!same(ctx, hold(oldFile, oldMap[type]), hold(newFile, newMap[type]))) {
      note(ctx, { operation: ctx.operation, location: `${location}.${type}`, reason: `content type ${type} changed and is not checked` });
    }
  }
}

function combinator(schema: Record<string, unknown> | undefined): unknown {
  if (!schema) return undefined;
  return schema.oneOf ?? schema.anyOf;
}

function compareSchema(ctx: DiffCtx, oldHeld: Held | undefined, newHeld: Held | undefined, path: string, direction: "request" | "response"): void {
  if (!oldHeld && !newHeld) return;
  if (oldHeld && !newHeld) {
    if (direction === "request") ctx.breaking.push(change("request_field_removed", ctx.operation, `request field ${path} removed`, path));
    else ctx.breaking.push(change("success_response_field_removed", ctx.operation, `success response field ${path} removed`, path));
    return;
  }
  if (!oldHeld || !newHeld || same(ctx, oldHeld, newHeld)) return;

  const oldFollow = follow(ctx.store, oldHeld, new Set());
  const newFollow = follow(ctx.store, newHeld, new Set());
  if (oldFollow.remote || newFollow.remote) {
    const assumed = new Set<string>();
    const sameRemote = Boolean(oldFollow.remote && newFollow.remote && oldFollow.remote === newFollow.remote);
    if (sameRemote && sameFlatLayers(ctx, oldFollow, newFollow, assumed) && same(ctx, hold(oldHeld.file, isPlainObject(oldHeld.node) ? withoutRef(oldHeld.node) : {}), hold(newHeld.file, isPlainObject(newHeld.node) ? withoutRef(newHeld.node) : {}))) {
      return;
    }
    note(ctx, {
      operation: ctx.operation,
      location: path,
      reason: `remote $ref not checked: ${oldFollow.remote ?? ""} -> ${newFollow.remote ?? ""}`.trim(),
    });
    return;
  }
  const oldMerged = mergeAllOf(ctx.store, oldHeld);
  const newMerged = mergeAllOf(ctx.store, newHeld);
  const pair = `${oldMerged.id}|${newMerged.id}|${direction}`;
  if (ctx.visiting.has(pair) || ctx.compared.has(pair)) return;
  ctx.visiting.add(pair);

  compareUncheckedKeywords(ctx, path || "(schema)", oldMerged, newMerged);

  const oldType = typeInfo(oldMerged.node);
  const newType = typeInfo(newMerged.node);
  const typeBreak = direction === "request" ? requestTypeBreaks(oldType, newType) : responseTypeBreaks(oldType, newType);
  if (typeBreak) {
    ctx.breaking.push(change("type_changed", ctx.operation, `${direction} field ${path} type changed from ${typeLabel(oldType)} to ${typeLabel(newType)}`, path));
  }

  const oldEnum = enumList(oldMerged.node);
  const newEnum = enumList(newMerged.node);
  if (direction === "request") {
    if (oldEnum && newEnum) {
      const next = new Set(newEnum);
      for (const value of oldEnum) {
        if (!next.has(value)) ctx.breaking.push(change("request_enum_value_removed", ctx.operation, `request field ${path} enum value ${value} removed`, path));
      }
    } else if (!oldEnum && newEnum) {
      ctx.breaking.push(change("request_enum_constrained", ctx.operation, `request field ${path} gained an enum`, path));
    }
  }

  const oldObj = isPlainObject(oldMerged.node) ? oldMerged.node : undefined;
  const newObj = isPlainObject(newMerged.node) ? newMerged.node : undefined;
  const oldCombo = combinator(oldObj);
  const newCombo = combinator(newObj);
  const comboChanged = !same(ctx, hold(oldMerged.file, oldCombo), hold(newMerged.file, newCombo));
  if (comboChanged && ((!oldCombo && newCombo) || (oldCombo && !newCombo))) {
    ctx.visiting.delete(pair);
    ctx.compared.add(pair);
    return;
  }

  const oldIsObject = oldType.any || (!oldType.any && oldType.types.has("object")) || isPlainObject(oldObj?.properties);
  const newIsObject = newType.any || (!newType.any && newType.types.has("object")) || isPlainObject(newObj?.properties);
  if (oldIsObject || newIsObject) {
    const oldProps = oldObj && isPlainObject(oldObj.properties) ? oldObj.properties : {};
    const newProps = newObj && isPlainObject(newObj.properties) ? newObj.properties : {};
    const oldReq = new Set(oldObj && Array.isArray(oldObj.required) ? oldObj.required.map(String) : []);
    const newReq = new Set(newObj && Array.isArray(newObj.required) ? newObj.required.map(String) : []);
    const names = new Set([...Object.keys(oldProps), ...Object.keys(newProps), ...oldReq, ...newReq]);
    for (const name of names) {
      const childPath = path ? `${path}.${name}` : name;
      const oldSchema = oldProps[name];
      const newSchema = newProps[name];
      const skipRequest = direction === "request" && (flagOf(ctx.store, oldMerged.file, oldSchema, "readOnly") || flagOf(ctx.store, newMerged.file, newSchema ?? oldSchema, "readOnly"));
      const skipResponse = direction === "response" && (flagOf(ctx.store, oldMerged.file, oldSchema, "writeOnly") || flagOf(ctx.store, newMerged.file, newSchema ?? oldSchema, "writeOnly"));
      if (skipRequest || skipResponse) {
        if (!same(ctx, hold(oldMerged.file, oldSchema), hold(newMerged.file, newSchema))) {
          note(ctx, {
            operation: ctx.operation,
            location: childPath,
            reason: `${skipRequest ? "readOnly" : "writeOnly"} field ${childPath} changed and is not checked`,
          });
        }
        continue;
      }
      const oldHas = name in oldProps || oldReq.has(name);
      const newHas = name in newProps || newReq.has(name);
      if (oldHas && !newHas) {
        if (direction === "request") ctx.breaking.push(change("request_field_removed", ctx.operation, `request field ${childPath} removed`, childPath));
        else ctx.breaking.push(change("success_response_field_removed", ctx.operation, `success response field ${childPath} removed`, childPath));
        continue;
      }
      if (!oldHas && newHas) {
        if (direction === "request" && newReq.has(name)) {
          ctx.breaking.push(change("request_field_newly_required", ctx.operation, `request field ${childPath} is now required`, childPath));
        }
        continue;
      }
      if (direction === "request" && !oldReq.has(name) && newReq.has(name)) {
        ctx.breaking.push(change("request_field_newly_required", ctx.operation, `request field ${childPath} is now required`, childPath));
      }
      if (direction === "response" && oldReq.has(name) && !newReq.has(name)) {
        ctx.breaking.push(change("success_response_field_made_optional", ctx.operation, `success response field ${childPath} made optional`, childPath));
      }
      const oldProp = oldProps[name] !== undefined ? hold(oldMerged.file, oldProps[name]) : hold(oldMerged.file, {});
      const newProp = newProps[name] !== undefined ? hold(newMerged.file, newProps[name]) : hold(newMerged.file, {});
      compareSchema(ctx, oldProp, newProp, childPath, direction);
    }
  }

  const oldItems = oldObj?.items;
  const newItems = newObj?.items;
  if (Array.isArray(oldItems) || Array.isArray(newItems)) {
    if (!same(ctx, hold(oldMerged.file, oldItems), hold(newMerged.file, newItems))) {
      note(ctx, { operation: ctx.operation, location: `${path}.items`, reason: "items changed and is not checked" });
    }
  } else {
    const oldIsArray = (!oldType.any && oldType.types.has("array")) || oldItems !== undefined;
    const newIsArray = (!newType.any && newType.types.has("array")) || newItems !== undefined;
    if (oldIsArray || newIsArray) {
      const itemPath = path ? `${path}[]` : "[]";
      compareSchema(ctx, oldItems !== undefined ? hold(oldMerged.file, oldItems) : hold(oldMerged.file, true), newItems !== undefined ? hold(newMerged.file, newItems) : hold(newMerged.file, true), itemPath, direction);
    }
  }

  ctx.visiting.delete(pair);
  ctx.compared.add(pair);
}

function paramLookupKey(param: ParamView, pathNames: string[], otherPathNames: string[]): string {
  if (param.in === "path") {
    const idx = pathNames.indexOf(param.name);
    if (idx >= 0) return `path:${idx}`;
    const otherIdx = otherPathNames.indexOf(param.name);
    if (otherIdx >= 0) return `path:${otherIdx}`;
    return `path:${param.name}`;
  }
  if (param.in === "header") return `header:${param.name.toLowerCase()}`;
  return `${param.in}:${param.name}`;
}

function compareParameters(ctx: DiffCtx, oldOp: OperationView, newOp: OperationView): void {
  const oldPathNames = pathParamNames(oldOp.path);
  const newPathNames = pathParamNames(newOp.path);
  const oldMap = new Map(oldOp.parameters.map((p) => [paramLookupKey(p, oldPathNames, newPathNames), p]));
  const newMap = new Map(newOp.parameters.map((p) => [paramLookupKey(p, newPathNames, oldPathNames), p]));
  for (const [key, oldParam] of oldMap) {
    const loc = oldParam.in === "header" ? `header.${oldParam.name.toLowerCase()}` : `${oldParam.in}.${oldParam.name}`;
    const next = newMap.get(key);
    if (!next) {
      ctx.breaking.push(change("request_field_removed", ctx.operation, `request field ${loc} removed`, loc));
      continue;
    }
    if (!oldParam.required && next.required) ctx.breaking.push(change("request_field_newly_required", ctx.operation, `request field ${loc} is now required`, loc));
    compareSchema(ctx, oldParam.schema, next.schema, loc, "request");
    compareContent(ctx, `${ctx.operation}.${loc}`, oldParam.content, next.content, oldParam.file, next.file);
    noteDifferingKeys(ctx, loc, oldParam.raw, next.raw, oldParam.file, next.file, PARAM_HANDLED);
  }
  for (const [key, next] of newMap) {
    if (oldMap.has(key) || !next.required) continue;
    const loc = next.in === "header" ? `header.${next.name.toLowerCase()}` : `${next.in}.${next.name}`;
    ctx.breaking.push(change("request_field_newly_required", ctx.operation, `request field ${loc} is now required`, loc));
  }
}

function findResponse(code: string, responses: ResponseView[]): ResponseView | undefined {
  const exact = responses.find((r) => r.code === code);
  if (exact) return exact;
  if (isSuccessCode(code) || code === "default") {
    const range = responses.find((r) => r.code === "2XX" || r.code === "2xx");
    if (range) return range;
    if (code === "2XX" || code === "2xx") return responses.find((r) => isSuccessCode(r.code));
  }
  return undefined;
}

function compareResponsePair(ctx: DiffCtx, oldResp: ResponseView, next: ResponseView, loc: string): void {
  compareContent(ctx, `${ctx.operation}.responses.${oldResp.code}`, oldResp.content, next.content, oldResp.file ?? "", next.file ?? "");
  if (oldResp.raw && next.raw) noteDifferingKeys(ctx, `${oldResp.code}`, oldResp.raw, next.raw, oldResp.file ?? "", next.file ?? "", RESPONSE_HANDLED);
  if (oldResp.schema && !next.schema) ctx.breaking.push(change("success_response_field_removed", ctx.operation, `success response field ${loc} removed`, loc));
  else if (!oldResp.schema && next.schema) compareSchema(ctx, hold(oldResp.file ?? "", {}), next.schema, loc, "response");
  else if (oldResp.schema && next.schema) compareSchema(ctx, oldResp.schema, next.schema, loc, "response");
}

function compareOperations(ctx: DiffCtx, oldOp: OperationView, newOp: OperationView): void {
  // Each operation lists its own breaks, also those in a schema it shares with others.
  ctx.compared = new Set();
  const unreadBefore = new Set(oldOp.unread);
  const unreadAfter = new Set(newOp.unread);
  const unreadChanged = [...oldOp.unread.filter((u) => !unreadAfter.has(u)), ...newOp.unread.filter((u) => !unreadBefore.has(u))];
  for (const item of unreadChanged) note(ctx, { operation: ctx.operation, location: item, reason: `remote $ref not checked: ${item}` });
  const unreadable = (where: string) => [...oldOp.unread, ...newOp.unread].some((u) => u.startsWith(`${where}: `));
  if (!same(ctx, hold(oldOp.file, oldOp.callbacks), hold(newOp.file, newOp.callbacks))) {
    note(ctx, { operation: ctx.operation, location: `${ctx.operation}.callbacks`, reason: "callbacks changed and is not checked" });
  }
  noteDifferingKeys(ctx, ctx.operation, oldOp.raw, newOp.raw, oldOp.file, newOp.file, OPERATION_HANDLED);
  compareParameters(ctx, oldOp, newOp);
  const oldBody = unreadable("requestBody") ? undefined : oldOp.requestBody;
  const newBody = unreadable("requestBody") ? undefined : newOp.requestBody;
  if (oldBody?.raw && newBody?.raw) noteDifferingKeys(ctx, `${ctx.operation}.requestBody`, oldBody.raw, newBody.raw, oldBody.file ?? oldOp.file, newBody.file ?? newOp.file, BODY_HANDLED);
  compareContent(ctx, `${ctx.operation}.requestBody`, oldBody?.content, newBody?.content, oldBody?.file ?? oldOp.file, newBody?.file ?? newOp.file);
  if (oldBody?.schema && !newBody?.schema) {
    ctx.breaking.push(change("request_field_removed", ctx.operation, "request field body removed", "body"));
  } else if (!oldBody && newBody?.required) {
    ctx.breaking.push(change("request_field_newly_required", ctx.operation, "request field body is now required", "body"));
  } else if (oldBody && newBody) {
    if (!oldBody.required && newBody.required) ctx.breaking.push(change("request_field_newly_required", ctx.operation, "request field body is now required", "body"));
    if (oldBody.schema && newBody.schema) compareSchema(ctx, oldBody.schema, newBody.schema, "body", "request");
    else if (!oldBody.schema && newBody.schema) compareSchema(ctx, hold(oldBody.file ?? oldOp.file, {}), newBody.schema, "body", "request");
  } else if (!oldBody?.schema && newBody?.schema && newBody.required) {
    compareSchema(ctx, hold(newOp.file, {}), newBody.schema, "body", "request");
  }

  const matchedNew = new Set<ResponseView>();
  for (const oldResp of oldOp.success) {
    const next = findResponse(oldResp.code, newOp.success);
    const loc = `${oldResp.code}.body`;
    if (unreadable(`responses.${oldResp.code}`) && next) continue;
    if (!next) {
      ctx.breaking.push(change("success_response_field_removed", ctx.operation, `success response field ${loc} removed`, loc));
      continue;
    }
    matchedNew.add(next);
    compareResponsePair(ctx, oldResp, next, loc);
  }
  for (const next of newOp.success) {
    if (matchedNew.has(next)) continue;
    if (oldOp.success.some((oldResp) => findResponse(oldResp.code, [next]) || findResponse(next.code, [oldResp]))) continue;
    note(ctx, { operation: ctx.operation, location: `${ctx.operation}.responses.${next.code}`, reason: `success response ${next.code} changed and is not checked` });
  }

  const oldOther = new Map(oldOp.otherResponses.map((r) => [r.code, r]));
  const newOther = new Map(newOp.otherResponses.map((r) => [r.code, r]));
  for (const code of new Set([...oldOther.keys(), ...newOther.keys()])) {
    const left = oldOther.get(code);
    const right = newOther.get(code);
    if (!same(ctx, hold(oldOp.file, left?.raw ?? left), hold(newOp.file, right?.raw ?? right))) {
      note(ctx, { operation: ctx.operation, location: `${ctx.operation}.responses.${code}`, reason: `response ${code} changed and is not checked` });
    }
  }
}

function matchOperations(oldOps: OperationView[], newOps: OperationView[]): { oldOp: OperationView; newOp?: OperationView }[] {
  const used = new Set<OperationView>();
  const pairs: { oldOp: OperationView; newOp?: OperationView }[] = [];
  for (const oldOp of oldOps) {
    const candidates = newOps.filter((op) => op.key === oldOp.key && !used.has(op));
    const exact = candidates.find((op) => op.path === oldOp.path) ?? candidates[0];
    if (exact) used.add(exact);
    pairs.push({ oldOp, newOp: exact });
  }
  return pairs;
}

function componentMap(doc: Record<string, unknown>, kind: string): Record<string, unknown> {
  return isPlainObject(doc.components) && isPlainObject(doc.components[kind]) ? (doc.components[kind] as Record<string, unknown>) : {};
}

function notePathMap(ctx: DiffCtx, oldDoc: LoadedDoc, newDoc: LoadedDoc): void {
  const left = isPlainObject(oldDoc.doc.paths) ? oldDoc.doc.paths : {};
  const right = isPlainObject(newDoc.doc.paths) ? newDoc.doc.paths : {};
  for (const path of new Set([...Object.keys(left), ...Object.keys(right)])) {
    const oldItem = left[path];
    const newItem = right[path];
    if ((oldItem !== undefined && !isPlainObject(oldItem)) || (newItem !== undefined && !isPlainObject(newItem))) {
      if (!same(ctx, hold(oldDoc.file, oldItem), hold(newDoc.file, newItem))) {
        note(ctx, { location: path, reason: `${path} changed and is not checked` });
      }
    }
  }
}

/** Every node a local $ref points at, starting from the paths and webhooks of one file. */
function referenced(doc: Record<string, unknown>): Set<unknown> {
  const targets = new Set<unknown>();
  const walked = new Set<unknown>();
  const todo: { node: unknown; named: boolean }[] = [
    { node: doc.paths, named: true },
    { node: doc.webhooks, named: true },
  ];
  for (let next = todo.pop(); next; next = todo.pop()) {
    const { node, named } = next;
    if (node === null || typeof node !== "object" || walked.has(node)) continue;
    walked.add(node);
    for (const [key, value] of Object.entries(node)) {
      if (!named && isAnnotation(key)) continue;
      if (!named && key === "$ref" && typeof value === "string" && value.startsWith("#")) {
        const target = getPointer(doc, value.slice(1));
        targets.add(target);
        todo.push({ node: target, named: false });
      } else todo.push({ node: value, named: !named && NAME_MAPS.has(key) });
    }
  }
  return targets;
}

const COMPONENT_KINDS = ["schemas", "parameters", "responses", "requestBodies", "headers", "links", "callbacks", "pathItems", "securitySchemes"];

/**
 * A component an old operation refers to is compared where it is used. Any other one may still
 * be used by name (a security scheme, a discriminator), so a change to it is noted. One that is
 * only in the new file had no caller before.
 */
function noteOtherComponents(ctx: DiffCtx, oldDoc: LoadedDoc, newDoc: LoadedDoc): void {
  const used = referenced(oldDoc.doc);
  ctx.operation = "";
  for (const kind of COMPONENT_KINDS) {
    const right = componentMap(newDoc.doc, kind);
    for (const [name, left] of Object.entries(componentMap(oldDoc.doc, kind))) {
      if (used.has(left) || same(ctx, hold(oldDoc.file, left), hold(newDoc.file, right[name]))) continue;
      note(ctx, { location: `components.${kind}.${name}`, reason: `components.${kind}.${name} changed and is not checked` });
    }
  }
}

function scenarioText(loaded: LoadedScenario): string {
  return `${loaded.scenario.name}\n${JSON.stringify(loaded.scenario)}`;
}

function pathVariants(path: string): string[] {
  const colon = path.replace(/\{([^}]+)\}/g, ":$1");
  return [...new Set([path, colon])];
}

function scenarioTouches(text: string, op: OperationView, altPath?: string): boolean {
  if (op.operationId && text.includes(op.operationId)) return true;
  for (const path of [...pathVariants(op.path), ...(altPath ? pathVariants(altPath) : [])]) {
    if (text.includes(`${op.method} ${path}`) || text.includes(`${op.method.toLowerCase()} ${path}`)) return true;
    if (text.includes(path)) return true;
  }
  return false;
}

function attachScenarios(result: ApiDiffResult, scenariosDir: string | undefined, ops: OperationView[], altPaths: Map<string, string>): void {
  if (!scenariosDir) return;
  const loaded = loadScenarios([scenariosDir]);
  const haystacks = loaded.map((s) => ({ name: s.scenario.name, text: scenarioText(s) }));
  for (const item of result.breaking) {
    const op = ops.find((candidate) => candidate.display === item.operation);
    if (!op) continue;
    item.scenarios = haystacks.filter((s) => scenarioTouches(s.text, op, altPaths.get(op.display))).map((s) => s.name);
  }
}

function comparePathItems(ctx: DiffCtx, oldOps: OperationView[], newOps: OperationView[]): void {
  const seen = new Set<string>();
  for (const oldOp of oldOps) {
    const id = `${oldOp.itemFile}|${oldOp.path}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const next = newOps.find((op) => op.key === oldOp.key);
    if (!next) continue;
    ctx.operation = "";
    noteDifferingKeys(ctx, oldOp.path, oldOp.item, next.item, oldOp.itemFile, next.itemFile, PATH_HANDLED);
  }
}

export function diffOpenApi(oldFile: string, newFile: string, scenariosDir?: string): ApiDiffResult {
  inlineSeq = 0;
  const oldDoc = loadOpenApiFile(oldFile);
  const newDoc = loadOpenApiFile(newFile);
  const store: Store = { docs: new Map([[oldDoc.file, oldDoc], [newDoc.file, newDoc]]), merged: new Map(), resolved: new Map(), follows: new Map() };
  const unreadBefore: string[] = [];
  const unreadAfter: string[] = [];
  const oldOps = readOperations(store, oldDoc, unreadBefore);
  const newOps = readOperations(store, newDoc, unreadAfter);
  const breaking: ApiChange[] = [];
  const notChecked: NotChecked[] = [];
  const ctx: DiffCtx = { store, operation: "", breaking, notChecked, compared: new Set(), visiting: new Set(), settled: new Map() };

  for (const item of [...unreadBefore.filter((u) => !unreadAfter.includes(u)), ...unreadAfter.filter((u) => !unreadBefore.includes(u))]) {
    note(ctx, { location: item, reason: `remote $ref not checked: ${item}` });
  }
  const minor = (doc: LoadedDoc) => String(doc.doc.openapi).split(".").slice(0, 2).join(".");
  if (minor(oldDoc) !== minor(newDoc)) {
    note(ctx, { location: "openapi", reason: "openapi changed and is not checked" });
  }
  if (!same(ctx, hold(oldDoc.file, oldDoc.doc.webhooks), hold(newDoc.file, newDoc.doc.webhooks), true)) {
    note(ctx, { location: "webhooks", reason: "webhooks changed and is not checked" });
  }
  if (isPlainObject(oldDoc.doc.components) || isPlainObject(newDoc.doc.components)) {
    noteDifferingKeys(
      ctx,
      "components",
      oldDoc.doc.components,
      newDoc.doc.components,
      oldDoc.file,
      newDoc.file,
      new Set([...COMPONENT_KINDS, "examples"]),
    );
  }
  notePathMap(ctx, oldDoc, newDoc);
  noteDifferingKeys(ctx, "", oldDoc.doc, newDoc.doc, oldDoc.file, newDoc.file, ROOT_HANDLED);
  comparePathItems(ctx, oldOps, newOps);

  const altPaths = new Map<string, string>();
  for (const { oldOp, newOp } of matchOperations(oldOps, newOps)) {
    if (!newOp) {
      breaking.push(change("operation_removed", oldOp.display, `operation ${oldOp.display} removed`));
      continue;
    }
    ctx.operation = oldOp.display;
    altPaths.set(oldOp.display, newOp.path);
    compareOperations(ctx, oldOp, newOp);
  }
  noteOtherComponents(ctx, oldDoc, newDoc);
  const result: ApiDiffResult = { oldFile: oldDoc.file, newFile: newDoc.file, breaking, notChecked };
  attachScenarios(result, scenariosDir, oldOps, altPaths);
  return result;
}

export function apiDiffExitCode(result: ApiDiffResult): number {
  return result.breaking.length || result.notChecked.length ? 1 : 0;
}

export function formatApiDiff(result: ApiDiffResult): string {
  const lines: string[] = [];
  lines.push(`faultplane api-diff: ${result.breaking.length} breaking change(s), ${result.notChecked.length} not checked`);
  for (const item of result.breaking) {
    lines.push(`  BREAK ${item.operation}: ${item.detail}`);
    if (item.scenarios.length) lines.push(`    scenarios: ${item.scenarios.join(", ")}`);
  }
  for (const item of result.notChecked) {
    const where = item.operation ? `${item.operation} ` : "";
    const loc = item.location ? `${item.location}: ` : "";
    lines.push(`  not checked ${where}${loc}${item.reason}`);
  }
  if (!result.breaking.length && !result.notChecked.length) lines.push("  no breaking changes");
  return lines.join("\n") + "\n";
}
