# Changelog

## 0.3.0 (2026-12-31)

### Changed

- `POST /_faultplane/assert` refuses `script` assertions with `400 script_not_allowed`. `faultplane report --assert` still runs them, now in its own process, with paths resolved from the assert file's directory.
- An empty `--host` (or `host: ""` in the library) now binds `127.0.0.1` instead of every interface.
- `faultplane init` now writes `starter-agent.mjs` instead of `example-agent.mjs` for new projects; existing projects with `example-agent.mjs` keep using it.

### Added

- `faultplane api-diff <old-openapi> <new-openapi> [--scenarios <dir>] [--json]` compares two local OpenAPI 3 files and lists caller-breaking changes. Schemas are compared side by side; a local `$ref` is resolved when reached, including cycles, keys beside the reference, YAML merge keys, and percent-encoded pointers. A referenced schema file may omit the `openapi` key. A remote `$ref`, a schema keyword the command does not walk, a changed `format` or limit, `additionalProperties` on a request or a response, non-JSON content, callbacks, webhooks, `security`, `servers`, response headers, error bodies, a new success status, or any other unrecognised key that differs between the files is reported as not checked, and the text output names the field. A change to the values of a success response enum is not reported. A new optional request field, a new response field, and a new operation stay exit 0. The command does not fetch vendor files or open pull requests.

### Fixed

- `faultplane report --json --assert <scenario>` now writes a single JSON document containing `ok` and `assertions` instead of printing plain text after the JSON.
- `faultplane report` now checks HTTP status and JSON parsing on both report and assert responses, writing one error line to standard error and exiting 2 on non-2xx or non-JSON responses.
- Requests with malformed percent-encoded paths (such as `/%E0%A4%A`) now return `400 bad_request` instead of `500`.

## 0.2.2 (2026-12-10)

- npm README matches the repository: the library example uses `FaultplaneServer`, and docs call the backends stand-in backends. The `fakeplane` keyword is dropped; the `fakeplane` command, environment variables, control path and config files keep working. No code change.

## 0.2.1 (2026-12-09)

- npm description and keywords updated for the faultplane name. No code change.

## 0.2.0 (2026-12-09)

fakeplane is now **faultplane**. Upgrade with `npm i faultplane`. Nothing you already run has to change.

- The npm package, the CLI, the GitHub repository (`shmindmaster/faultplane`) and the MCP registry entry (`io.github.shmindmaster/faultplane`) use the new name. The old repository URL redirects.
- Both `faultplane` and `fakeplane` commands are installed and run the same CLI.
- Agents get `FAULTPLANE_*` environment variables (URL, MCP_URL, ZENDESK_URL, SLACK_URL, LINEAR_URL, GENERIC_URL, SCENARIO, TURN_INDEX, DELIVERY_ID). Every one is also set under its `FAKEPLANE_*` name, and `faultplane report` reads `FAULTPLANE_URL` or `FAKEPLANE_URL`.
- The control API is served at `/_faultplane/*`. `/_fakeplane/*` keeps working.
- Config files are found as `faultplane.config.{yaml,yml,json}`, then `fakeplane.config.{yaml,yml,json}`. `faultplane init` leaves an existing `fakeplane.config.yaml` in place.
- Turn payloads and JSON reports carry the version as both `faultplane` and `fakeplane`. HTTP agents get both `X-Faultplane-Delivery-Id` and `X-Fakeplane-Delivery-Id`.
- `from-trace` labels native traces `faultplane`; a trace that declares `format: fakeplane` keeps that label.
- Internal server errors return `code: "faultplane_error"` with `legacy_code: "fakeplane_error"`.
- The GitHub Action runs `npx faultplane` when `version` is set; pinned `0.1.x` versions still install `fakeplane`. The JUnit default file name stays `fakeplane-junit.xml`.
- Library: `FaultplaneServer` and the `FaultplaneConfig` type are exported next to the existing `FakeServer` and `FakeplaneConfig` names.
- The final `fakeplane` npm release (0.2.1) depends on faultplane, keeps the `fakeplane` command working, and is deprecated in favour of faultplane.

## 0.1.2 (2026-12-08)

- Listed in the MCP registry as `io.github.shmindmaster/fakeplane` (`fakeplane mcp` over stdio). No behaviour change.
- The repository now ships pre-commit hooks for `subtext-scan` and `prompt-safeguards`.

## 0.1.1 (2026-10-25)

- The CLI honours `FORCE_COLOR`: PASS/FAIL badges and marks keep their colour when output is piped, recorded or in CI logs. `FORCE_COLOR=0` turns colour off; otherwise `NO_COLOR` turns it off and a terminal turns it on.

## 0.1.0 (2026-10-23)

First release.

- Stateful fakes: Zendesk-style tickets, Slack-style messages, Linear-style issues (GraphQL), and generic JSON collections, routes and tools.
- Served over HTTP (REST/GraphQL shapes of the real APIs) and MCP (Streamable HTTP and stdio), recording every call and side effect.
- Scenario files (YAML/JSON): seed state, scripted user turns, duplicate deliveries, faults (timeouts that commit, 429s, errors, partial failures, latency, dropped connections), idempotency keys.
- Assertions on effects, calls, state, PII, duplicates, agent output and custom scripts.
- `fakeplane run` with console, JUnit, JSON and Markdown reports; `--repeat` and pass rates.
- `fakeplane from-trace`: OTLP JSON, OpenAI and Anthropic transcripts to regression scenarios, with PII redaction.
- `fakeplane up`, `report`, `mcp`, `validate`, `demo`, `init`.
- GitHub Action that fails the job when a scenario fails.
- Examples: OpenAI tool calling, Anthropic tool use, MCP SDK client.
