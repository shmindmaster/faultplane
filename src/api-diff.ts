import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, relative, resolve } from "node:path";
import { parse } from "yaml";
import { loadScenarios, type LoadedScenario } from "./scenario.js";
import { isPlainObject } from "./util.js";

const METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"] as const;
const UNSUPPORTED_SCHEMA = ["oneOf", "anyOf", "not", "if", "then", "else", "dependentSchemas", "patternProperties", "unevaluatedProperties", "prefixItems"] as const;
const LIMIT_KEYS = [
  "format",
  "maxLength",
  "minLength",
  "pattern",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "maxItems",
  "minItems",
  "uniqueItems",
  "maxProperties",
  "minProperties",
  "additionalProperties",
  "additionalItems",
  "unevaluatedItems",
  "contains",
  "minContains",
  "maxContains",
  "dependentRequired",
] as const;

/** Where mergeAllOf keeps the remote parts it could not read. */
const REMOTE_PART = "x-faultplane-remote-part";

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
}

interface Held {
  file: string;
  node: unknown;
  id: string;
}

interface ParamView {
  name: string;
  in: string;
  required: boolean;
  schema: Held;
}

interface ResponseView {
  code: string;
  schema?: Held;
  content?: unknown;
  file?: string;
}

interface OperationView {
  key: string;
  display: string;
  method: string;
  path: string;
  operationId?: string;
  parameters: ParamView[];
  requestBody?: { required: boolean; schema?: Held; content?: unknown; file?: string };
  success: ResponseView[];
  callbacks?: unknown;
  file: string;
  /** Parts behind a remote $ref, as "where: ref". */
  unread: string[];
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

export function loadOpenApiFile(file: string): LoadedDoc {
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
    if (ext === ".yaml" || ext === ".yml") parsed = parse(text);
    else if (ext === ".json" || text.trimStart().startsWith("{")) parsed = JSON.parse(text);
    else parsed = parse(text);
  } catch (err) {
    failRead(file, (err as Error).message);
  }
  if (!isPlainObject(parsed)) failRead(file, "OpenAPI document must be an object");
  const version = parsed.openapi;
  if (typeof version !== "string" || !version.startsWith("3.")) failRead(file, "expected an OpenAPI 3 document");
  return { file: abs, doc: parsed };
}

function decodePointer(token: string): string {
  return token.replace(/~1/g, "/").replace(/~0/g, "~");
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

function isOas31(doc: Record<string, unknown>): boolean {
  return !String(doc.openapi).startsWith("3.0");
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

function loadCached(store: Store, file: string): LoadedDoc {
  const abs = resolve(file);
  const hit = store.docs.get(abs);
  if (hit) return hit;
  const loaded = loadOpenApiFile(abs);
  store.docs.set(abs, loaded);
  return loaded;
}

function note(ctx: DiffCtx, item: NotChecked): void {
  if (!ctx.notChecked.some((n) => n.operation === item.operation && n.location === item.location && n.reason === item.reason)) ctx.notChecked.push(item);
}

function change(kind: BreakingKind, operation: string, detail: string, field?: string): ApiChange {
  return { kind, operation, field, detail, scenarios: [] };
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

/** Texts and samples that change nothing for a caller. */
const ANNOTATIONS = new Set(["description", "title", "summary", "example", "examples", "externalDocs", "deprecated"]);

/**
 * True when both nodes mean the same after following every local $ref. A plain text
 * comparison would call two references equal while the schemas behind them differ.
 */
function same(ctx: DiffCtx, left: Held, right: Held): boolean {
  const assumed = new Set<string>();
  const equal = sameNode(ctx, left, right, assumed, false);
  // Pairs assumed equal on the way hold only if nothing below them differed.
  if (equal) for (const pair of assumed) ctx.settled.set(pair, true);
  return equal;
}

function sameNode(ctx: DiffCtx, left: Held, right: Held, assumed: Set<string>, named: boolean): boolean {
  const { store, settled } = ctx;
  const a = follow(store, left, new Set());
  const b = follow(store, right, new Set());
  if (a.remote || b.remote) return a.remote === b.remote;
  const x = a.held.node;
  const y = b.held.node;
  if (x === null || y === null || typeof x !== "object" || typeof y !== "object") return x === y;
  const pair = `${a.held.id}|${b.held.id}|${named}`;
  const known = settled.get(pair);
  if (known !== undefined) return known;
  if (assumed.has(pair)) return true;
  assumed.add(pair);
  const child = (v: unknown, w: unknown, names: boolean) => sameNode(ctx, hold(a.held.file, v), hold(b.held.file, w), assumed, names);
  const equal = sameParts(x, y, named, child);
  if (!equal) settled.set(pair, false);
  return equal;
}

function sameParts(x: object, y: object, named: boolean, child: (v: unknown, w: unknown, names: boolean) => boolean): boolean {
  if (Array.isArray(x) || Array.isArray(y)) {
    return Array.isArray(x) && Array.isArray(y) && x.length === y.length && x.every((v, i) => child(v, y[i], false));
  }
  const l = x as Record<string, unknown>;
  const m = y as Record<string, unknown>;
  // Inside "properties" a key is a field name, so "title" there is a real field.
  const counts = (key: string) => named || !(ANNOTATIONS.has(key) || key.startsWith("x-"));
  const keys = new Set([...Object.keys(l), ...Object.keys(m)].filter(counts));
  for (const key of keys) {
    if (l[key] === undefined || m[key] === undefined) {
      if (l[key] !== m[key]) return false;
    } else if (!child(l[key], m[key], !named && key === "properties")) return false;
  }
  return true;
}

/** Each reference with keys beside it is combined once, so a cycle through it is recognised. */
const combined = new WeakMap<object, Held>();

function follow(
  store: Store,
  held: Held,
  seen: Set<string>,
): { held: Held; remote?: string; cycle?: boolean } {
  let current = held;
  while (isPlainObject(current.node) && typeof current.node.$ref === "string") {
    const ref = current.node.$ref;
    if (isRemoteRef(ref)) return { held: current, remote: ref };
    const hash = ref.indexOf("#");
    const filePart = hash === -1 ? ref : ref.slice(0, hash);
    const pointer = hash === -1 ? "" : ref.slice(hash + 1);
    const targetFile = filePart ? resolve(dirname(current.file), filePart) : current.file;
    const normalized = pointer.startsWith("/") || pointer === "" ? pointer : `/${pointer}`;
    const key = `${targetFile}#${normalized}`;
    let loaded: LoadedDoc;
    try {
      loaded = loadCached(store, targetFile);
    } catch (err) {
      failRead(targetFile, err instanceof ApiDiffError ? err.message.replace(/^could not read [^:]+: /, "") : (err as Error).message);
    }
    const target = getPointer(loaded.doc, normalized);
    if (target === undefined) failRead(current.file, `unresolved $ref ${ref}`);
    if (seen.has(key)) return { held: hold(loaded.file, target, normalized), cycle: true };
    seen.add(key);
    const origin: object = current.node;
    const siblings = isOas31(loaded.doc) ? withoutRef(current.node) : undefined;
    if (siblings && Object.keys(siblings).length && isPlainObject(target)) {
      const known = combined.get(origin);
      // Read as "the target and also these keys", so neither replaces the other.
      const extra = rebase(siblings, current.file, loaded.file) as Record<string, unknown>;
      const plain = Object.keys(extra).every((k) => ANNOTATIONS.has(k) || k.startsWith("x-"));
      current = known ?? hold(loaded.file, plain && typeof target.$ref !== "string" ? { ...target, ...extra } : { allOf: [{ $ref: `#${normalized}` }, extra] });
      combined.set(origin, current);
    } else if (siblings && Object.keys(siblings).length) {
      current = hold(loaded.file, siblings);
    } else {
      current = hold(loaded.file, target, normalized);
    }
  }
  return { held: current };
}

function withoutRef(node: Record<string, unknown>): Record<string, unknown> {
  const { $ref: _ref, ...siblings } = node;
  return siblings;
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

function resolveHeld(store: Store, file: string, node: unknown): Held {
  return hold(file, node);
}

function resolveObject(store: Store, file: string, node: unknown): { file: string; node: unknown; remote?: string } {
  const followed = follow(store, hold(file, node), new Set());
  if (followed.remote) return { file, node, remote: followed.remote };
  return { file: followed.held.file, node: followed.held.node };
}

function mergeAllOf(store: Store, held: Held, active: Set<string> = new Set()): Held {
  const followed = follow(store, held, new Set());
  if (followed.remote || followed.cycle || !isPlainObject(followed.held.node) || !Array.isArray(followed.held.node.allOf)) return followed.held;
  if (active.has(followed.held.id)) return hold(followed.held.file, {});
  const within = new Set(active).add(followed.held.id);
  const schema = followed.held.node;
  const allOf = followed.held.node.allOf;
  const merged: Record<string, unknown> = { ...schema };
  delete merged.allOf;
  const props: Record<string, unknown> = isPlainObject(merged.properties) ? { ...(merged.properties as Record<string, unknown>) } : {};
  const required = new Set(Array.isArray(merged.required) ? merged.required.map(String) : []);
  for (const part of allOf) {
    const partHeld = mergeAllOf(store, hold(followed.held.file, part), within);
    if (!isPlainObject(partHeld.node)) continue;
    if (typeof partHeld.node.$ref === "string") {
      merged[REMOTE_PART] = [...((merged[REMOTE_PART] as string[] | undefined) ?? []), partHeld.node.$ref];
      continue;
    }
    const piece = rebase(partHeld.node, partHeld.file, followed.held.file) as Record<string, unknown>;
    if (piece.type && !merged.type) merged.type = piece.type;
    if (piece.nullable) merged.nullable = true;
    if (Array.isArray(piece.enum) && !merged.enum) merged.enum = piece.enum;
    if (piece.items && !merged.items) merged.items = piece.items;
    if (isPlainObject(piece.properties)) Object.assign(props, piece.properties);
    if (Array.isArray(piece.required)) for (const r of piece.required) required.add(String(r));
    for (const key of [...UNSUPPORTED_SCHEMA, ...LIMIT_KEYS, REMOTE_PART]) {
      if (piece[key] !== undefined && merged[key] === undefined) merged[key] = piece[key];
    }
  }
  if (Object.keys(props).length) merged.properties = props;
  if (required.size) merged.required = [...required];
  return hold(followed.held.file, merged);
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

function enumList(schema: unknown): string[] | undefined {
  if (!isPlainObject(schema) || !Array.isArray(schema.enum)) return undefined;
  return schema.enum.map((v) => JSON.stringify(v)).sort();
}

function normalizeLimit(key: string, value: unknown): unknown {
  if (key === "additionalProperties" && (value === undefined || value === true)) return true;
  return value;
}

function jsonContent(content: unknown): unknown {
  if (!isPlainObject(content)) return undefined;
  for (const [type, media] of Object.entries(content)) {
    if (type === "application/json" || type.startsWith("application/json;")) return isPlainObject(media) ? media.schema : undefined;
  }
  return undefined;
}

function pathTemplateKey(path: string): string {
  return path.replace(/\{[^}]+\}/g, "{}");
}

function pathParamNames(path: string): string[] {
  return [...path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
}

function successCodes(responses: unknown): string[] {
  if (!isPlainObject(responses)) return [];
  return Object.keys(responses)
    .filter((code) => code === "2XX" || code === "2xx" || /^2\d\d$/.test(code))
    .sort();
}

function schemaHeld(store: Store, file: string, schema: unknown): Held | undefined {
  if (schema === undefined) return undefined;
  return resolveHeld(store, file, schema);
}

function readParameters(store: Store, file: string, params: unknown, into: ParamView[], unread: string[]): void {
  if (!Array.isArray(params)) return;
  for (const raw of params) {
    const resolved = resolveObject(store, file, raw);
    if (resolved.remote) unread.push(`parameters: ${resolved.remote}`);
    if (resolved.remote || !isPlainObject(resolved.node) || typeof resolved.node.name !== "string" || typeof resolved.node.in !== "string") continue;
    const schemaNode = resolved.node.schema ?? (resolved.node.content ? jsonContent(resolved.node.content) : { type: resolved.node.type, enum: resolved.node.enum, items: resolved.node.items });
    const view: ParamView = {
      name: resolved.node.name,
      in: resolved.node.in,
      required: resolved.node.in === "path" ? true : resolved.node.required === true,
      schema: schemaHeld(store, resolved.file, schemaNode ?? { type: "string" })!,
    };
    const idx = into.findIndex((p) => p.in === view.in && p.name.toLowerCase() === view.name.toLowerCase());
    if (idx >= 0) into[idx] = view;
    else into.push(view);
  }
}

function readOperations(store: Store, loaded: LoadedDoc, unreadPaths: string[]): Map<string, OperationView> {
  const ops = new Map<string, OperationView>();
  const paths = loaded.doc.paths;
  if (paths !== undefined && !isPlainObject(paths)) failRead(loaded.file, "paths must be an object");
  if (!isPlainObject(paths)) return ops;
  for (const [path, itemRaw] of Object.entries(paths)) {
    const itemResolved = resolveObject(store, loaded.file, itemRaw);
    if (itemResolved.remote) unreadPaths.push(`${path}: ${itemResolved.remote}`);
    if (itemResolved.remote || !isPlainObject(itemResolved.node)) continue;
    const item = itemResolved.node;
    for (const method of METHODS) {
      const opRaw = item[method];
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
            schema: schema !== undefined ? schemaHeld(store, bodyResolved.file, schema) : undefined,
            content: bodyResolved.node.content,
            file: bodyResolved.file,
          };
        } else {
          if (bodyResolved.remote) unread.push(`requestBody: ${bodyResolved.remote}`);
          requestBody = { required: false, content: undefined };
        }
      }
      const success: ResponseView[] = [];
      if (isPlainObject(op.responses)) {
        for (const code of successCodes(op.responses)) {
          const respResolved = resolveObject(store, opResolved.file, op.responses[code]);
          if (respResolved.remote) unread.push(`responses.${code}: ${respResolved.remote}`);
          if (respResolved.remote || !isPlainObject(respResolved.node)) {
            success.push({ code });
            continue;
          }
          const schema = jsonContent(respResolved.node.content);
          success.push({
            code,
            schema: schema !== undefined ? schemaHeld(store, respResolved.file, schema) : undefined,
            content: respResolved.node.content,
            file: respResolved.file,
          });
        }
      }
      const key = `${method.toUpperCase()} ${pathTemplateKey(path)}`;
      ops.set(key, {
        key,
        display: `${method.toUpperCase()} ${path}`,
        method: method.toUpperCase(),
        path,
        operationId: typeof op.operationId === "string" ? op.operationId : undefined,
        parameters,
        requestBody,
        success,
        callbacks: op.callbacks,
        file: opResolved.file,
        unread,
      });
    }
  }
  return ops;
}

function compareUncheckedKeywords(ctx: DiffCtx, path: string, oldHeld: Held, newHeld: Held): void {
  const oldObj = isPlainObject(oldHeld.node) ? oldHeld.node : {};
  const newObj = isPlainObject(newHeld.node) ? newHeld.node : {};
  const differs = (left: unknown, right: unknown) => !same(ctx, hold(oldHeld.file, left), hold(newHeld.file, right));
  if (stable(oldObj[REMOTE_PART]) !== stable(newObj[REMOTE_PART])) {
    note(ctx, { operation: ctx.operation, location: path, reason: `remote $ref in allOf of ${path} not checked` });
  }
  for (const key of UNSUPPORTED_SCHEMA) {
    const left = oldObj[key];
    const right = newObj[key];
    if (left === undefined && right === undefined) continue;
    if (differs(left, right)) {
      note(ctx, { operation: ctx.operation, location: `${path}.${key}`, reason: `unsupported construct ${key}` });
    }
  }
  for (const key of LIMIT_KEYS) {
    const left = normalizeLimit(key, oldObj[key]);
    const right = normalizeLimit(key, newObj[key]);
    if (differs(left, right)) {
      note(ctx, { operation: ctx.operation, location: `${path}.${key}`, reason: `${key} changed and is not checked` });
    }
  }
}

function compareContent(ctx: DiffCtx, location: string, oldContent: unknown, newContent: unknown, oldFile: string, newFile: string): void {
  const oldTypes = isPlainObject(oldContent) ? Object.keys(oldContent).sort() : [];
  const newTypes = isPlainObject(newContent) ? Object.keys(newContent).sort() : [];
  if (!oldTypes.length && !newTypes.length) return;
  const oldJson = oldTypes.some((t) => t === "application/json" || t.startsWith("application/json;"));
  const newJson = newTypes.some((t) => t === "application/json" || t.startsWith("application/json;"));
  if (oldJson && newJson) return;
  if (!same(ctx, hold(oldFile, oldContent), hold(newFile, newContent))) {
    note(ctx, { operation: ctx.operation, location, reason: `content type ${(newTypes.length ? newTypes : oldTypes).join(", ")} is not checked` });
  }
}

function compareSchema(ctx: DiffCtx, oldHeld: Held | undefined, newHeld: Held | undefined, path: string, direction: "request" | "response"): void {
  if (!oldHeld && !newHeld) return;
  if (oldHeld && !newHeld) {
    if (direction === "request") ctx.breaking.push(change("request_field_removed", ctx.operation, `request field ${path} removed`, path));
    else ctx.breaking.push(change("success_response_field_removed", ctx.operation, `success response field ${path} removed`, path));
    return;
  }
  if (!oldHeld || !newHeld) return;

  const oldFollow = follow(ctx.store, oldHeld, new Set());
  const newFollow = follow(ctx.store, newHeld, new Set());
  if (oldFollow.remote || newFollow.remote) {
    if (oldFollow.remote && newFollow.remote && oldFollow.remote === newFollow.remote) return;
    note(ctx, {
      operation: ctx.operation,
      location: path,
      reason: `remote $ref not checked: ${oldFollow.remote ?? ""} -> ${newFollow.remote ?? ""}`.trim(),
    });
    return;
  }
  const oldMerged = mergeAllOf(ctx.store, oldFollow.held);
  const newMerged = mergeAllOf(ctx.store, newFollow.held);
  const pair = `${oldFollow.held.id}|${newFollow.held.id}|${direction}`;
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

  const oldIsArray = (!oldType.any && oldType.types.has("array")) || (oldObj && oldObj.items !== undefined);
  const newIsArray = (!newType.any && newType.types.has("array")) || (newObj && newObj.items !== undefined);
  if (oldIsArray || newIsArray) {
    const itemPath = path ? `${path}[]` : "[]";
    const oldItems = oldObj && oldObj.items !== undefined ? hold(oldMerged.file, oldObj.items) : hold(oldMerged.file, true);
    const newItems = newObj && newObj.items !== undefined ? hold(newMerged.file, newObj.items) : hold(newMerged.file, true);
    compareSchema(ctx, oldItems, newItems, itemPath, direction);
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
  }
  for (const [key, next] of newMap) {
    if (oldMap.has(key) || !next.required) continue;
    const loc = next.in === "header" ? `header.${next.name.toLowerCase()}` : `${next.in}.${next.name}`;
    ctx.breaking.push(change("request_field_newly_required", ctx.operation, `request field ${loc} is now required`, loc));
  }
}

function compareOperations(ctx: DiffCtx, oldOp: OperationView, newOp: OperationView): void {
  ctx.compared = new Set();
  ctx.visiting = new Set();
  const unreadBefore = new Set(oldOp.unread);
  const unreadAfter = new Set(newOp.unread);
  const unreadChanged = [...oldOp.unread.filter((u) => !unreadAfter.has(u)), ...newOp.unread.filter((u) => !unreadBefore.has(u))];
  for (const item of unreadChanged) note(ctx, { operation: ctx.operation, location: item, reason: `remote $ref not checked: ${item}` });
  const unreadable = (where: string) => [...oldOp.unread, ...newOp.unread].some((u) => u.startsWith(`${where}: `));
  if (!same(ctx, hold(oldOp.file, oldOp.callbacks), hold(newOp.file, newOp.callbacks))) {
    note(ctx, { operation: ctx.operation, location: `${ctx.operation}.callbacks`, reason: "unsupported construct callbacks" });
  }
  compareParameters(ctx, oldOp, newOp);
  const oldBody = unreadable("requestBody") ? undefined : oldOp.requestBody;
  const newBody = unreadable("requestBody") ? undefined : newOp.requestBody;
  compareContent(ctx, `${ctx.operation}.requestBody`, oldBody?.content, newBody?.content, oldBody?.file ?? oldOp.file, newBody?.file ?? newOp.file);
  if (oldBody?.schema && !newBody?.schema) {
    ctx.breaking.push(change("request_field_removed", ctx.operation, "request field body removed", "body"));
  } else if (!oldBody && newBody?.required) {
    ctx.breaking.push(change("request_field_newly_required", ctx.operation, "request field body is now required", "body"));
  } else if (oldBody && newBody) {
    if (!oldBody.required && newBody.required) ctx.breaking.push(change("request_field_newly_required", ctx.operation, "request field body is now required", "body"));
    if (oldBody.schema && newBody.schema) compareSchema(ctx, oldBody.schema, newBody.schema, "body", "request");
  } else if (!oldBody?.schema && newBody?.schema && newBody.required) {
    ctx.breaking.push(change("request_field_newly_required", ctx.operation, "request field body is now required", "body"));
  }

  const newSuccess = new Map(newOp.success.map((r) => [r.code, r]));
  for (const oldResp of oldOp.success) {
    const next = newSuccess.get(oldResp.code);
    const loc = `${oldResp.code}.body`;
    if (unreadable(`responses.${oldResp.code}`) && next) continue;
    if (!next) {
      ctx.breaking.push(change("success_response_field_removed", ctx.operation, `success response field ${loc} removed`, loc));
      continue;
    }
    compareContent(ctx, `${ctx.operation}.responses.${oldResp.code}`, oldResp.content, next.content, oldResp.file ?? oldOp.file, next.file ?? newOp.file);
    if (oldResp.schema && !next.schema) ctx.breaking.push(change("success_response_field_removed", ctx.operation, `success response field ${loc} removed`, loc));
    else if (oldResp.schema && next.schema) compareSchema(ctx, oldResp.schema, next.schema, loc, "response");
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

function attachScenarios(result: ApiDiffResult, scenariosDir: string | undefined, ops: Map<string, OperationView>, altPaths: Map<string, string>): void {
  if (!scenariosDir) return;
  const loaded = loadScenarios([scenariosDir]);
  const haystacks = loaded.map((s) => ({ name: s.scenario.name, text: scenarioText(s) }));
  for (const item of result.breaking) {
    const op = [...ops.values()].find((candidate) => candidate.display === item.operation);
    if (!op) continue;
    item.scenarios = haystacks.filter((s) => scenarioTouches(s.text, op, altPaths.get(op.display))).map((s) => s.name);
  }
}

export function diffOpenApi(oldFile: string, newFile: string, scenariosDir?: string): ApiDiffResult {
  const oldDoc = loadOpenApiFile(oldFile);
  const newDoc = loadOpenApiFile(newFile);
  const store: Store = { docs: new Map([[oldDoc.file, oldDoc], [newDoc.file, newDoc]]) };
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
  if (!same(ctx, hold(oldDoc.file, oldDoc.doc.webhooks), hold(newDoc.file, newDoc.doc.webhooks))) {
    note(ctx, { location: "webhooks", reason: "unsupported construct webhooks" });
  }

  const altPaths = new Map<string, string>();
  for (const [key, oldOp] of oldOps) {
    const next = newOps.get(key);
    if (!next) {
      breaking.push(change("operation_removed", oldOp.display, `operation ${oldOp.display} removed`));
      continue;
    }
    ctx.operation = oldOp.display;
    altPaths.set(oldOp.display, next.path);
    compareOperations(ctx, oldOp, next);
  }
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
    lines.push(`  not checked ${where}${item.reason}`);
  }
  if (!result.breaking.length && !result.notChecked.length) lines.push("  no breaking changes");
  return lines.join("\n") + "\n";
}
