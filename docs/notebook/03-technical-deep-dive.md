# Faultplane technical deep dive

Faultplane answers one question: **what did this agent do to the world, given that the world misbehaved?** It is a TypeScript package that runs as one local process.

## The shape of the system

At the center is an object called the **world**. It holds the state of every backend, the list of calls, the list of effects and a virtual clock. Around it sit five parts:

- **Backends** define what each system can do and how it changes the world.
- **The server** exposes the backends over ordinary web requests.
- **The MCP layer** exposes the same operations as assistant tools.
- **The runner** seeds the world, delivers turns, applies faults and starts the agent.
- **The assertions** read the world afterwards and decide pass or fail.

Web requests and assistant tools are two doors into the same operations. A reply sent through either door is the same event with the same name. A fault written once covers both, and a team that moves its agent from direct requests to MCP keeps its tests.

## The data model

**Call.** One attempt by the agent: the operation, the input, the response it saw, and the turn it belongs to.

**Effect.** One change to the world, such as a public reply or a refund. A single call can cause several effects: updating a ticket may add a reply and also change its status.

**State.** The records as they stand now.

**Turn.** One message from a person or one event from a system.

**Delivery.** One arrival of a turn. A duplicated turn has two deliveries with the same identity.

**Fault.** A rule: which operation, under what conditions, how many times, and what the agent sees.

Keeping calls and effects apart is the most important modelling choice. A call that returned an error may still have caused an effect. A call that succeeded may have caused none, because it repeated an earlier request with the same key. Tests that count calls get both cases wrong.

## Where AI is, and where it is not

The AI is the thing under test. Faultplane itself contains no model.

| Job | Who does it |
|---|---|
| Choosing tools and writing replies | The team's agent |
| Playing the help desk, chat and order system | Ordinary code |
| Deciding when a fault fires | Ordinary code, from the scenario |
| Judging the result | Ordinary code, comparing effects and state |

Many evaluation tools ask a second model to grade the first. That is sensible for tone or helpfulness. It is a poor way to count refunds. "Exactly one" is arithmetic, and arithmetic is cheap, repeatable and hard to persuade.

## Six engineering choices

### 1. Keep state instead of replaying responses

The *alternative* is record and replay, where a tool saves real responses and plays them back. It is quick to set up and good for checking formats.

It cannot test recovery. A careful agent reads the ticket after a timeout to see whether its reply arrived. A recording has no answer, because nobody recorded that question. Faultplane's help desk simply looks at the ticket.

### 2. Make "committed" a setting on the fault

Most tools can fake an error. Fewer separate the error from its cause. In Faultplane, a timeout can be marked as having saved its work. The change is applied to the world, then the agent is shown a failure.

The *alternative*, treating every error as "nothing happened", would reward the exact habit that causes double actions.

### 3. Honour keys the way real systems do

Many payment and order systems accept an idempotency key: a label meaning "this is the same request as before". Faultplane's backends support it. Repeat a write with the same key and you receive the first result, with no second effect.

The key gives a correct agent a way to win. Without it, a test could only punish retries. With it, a retry can be right or wrong depending on how it is done.

Careful agents also derive the key from the business action, such as "refund for this order", rather than from the attempt. A key that changes on every try protects nobody.

### 4. Use a virtual clock

Each call moves the world's clock forward by one second from a fixed start. Created times are therefore the same in every run.

The *alternative* was real time. It makes reports differ for no useful reason and turns comparisons into noise.

### 5. Give each scenario a fresh world

State lives in memory for one run and then disappears. Scenarios cannot contaminate each other, and there is no database to clean.

The *trade-off* is scale. This is a tool for correctness, not for load.

### 6. Fail when nothing is checked

A scenario with no assertions is reported as a failure. The *alternative* is a warning, and warnings get ignored. The rule removes a whole class of comforting, empty tests.

## Checking for private details

The privacy check looks for patterns: email addresses, phone numbers, bank and social security numbers, and card numbers that pass the standard checksum. It also knows the customer values placed in the scenario, so it can spot a seeded phone number in a chat message.

Pattern matching will miss some things, such as an address written in words, and will sometimes flag a harmless number. Teams can add values to watch for and values to allow.

When the check fails, the report masks what it found. A failing privacy test should not copy the private value into a build log.

## From a trace to a scenario

Faultplane reads a recorded incident and works backwards. It looks for user messages, tool calls and errors. It uses the names of tools to guess which ones write and which ones read. A tool called "refund" or "send" is treated as a write.

If the tool belongs to a system Faultplane imitates, the scenario uses the stateful version. Otherwise it creates a local tool with the same name and the recorded answers.

This is a starting draft on purpose. The generated checks say that there should be no more writes than there were distinct requests. The correct outcome needs a person.

## What the research says

A 2026 preprint from Microsoft Research supports the central design choice. It ran 25,930 test episodes with nine recent models and injected faults at the service boundary.

When a quick look could reveal whether a write had landed, the strongest models almost never repeated it: 0.5% of episodes. When a look could not help, because the request was still in flight or had been delivered twice, the same models repeated it in 56% and 74% of episodes. Agents reported success in 90% of the episodes in which they had duplicated something.

Offering a key on every write cut the duplicate rate from 28% to 4%. *(Source: "Where Does Exactly-Once Live?", arXiv, September 2026.)*

Two lessons follow. The agent's own report is not evidence. And the fix is often in the tools around the model, which is why both need testing together.

## Scope

The backends cover the actions support and operations agents use most, not every feature of the real products. They accept any login, so they are not a way to test permissions. User messages follow a script. The checks cover the situations a team has written down.

## What an engineer should take away

- Separate what was called from what was changed.
- Test the ambiguous failure, not only the clean one.
- Judge actions with counting, and save model graders for language.
- Give correct agents a correct path, then test that they take it.
