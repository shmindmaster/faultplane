# Faultplane features and workflows

Faultplane runs one loop: **set the scene, start the agent, deliver messages, inject faults, record effects, check the result**. It works from the command line. Everything runs on the engineer's own machine, and no message reaches a real customer.

## 1. See it work in a minute

**The person** runs the built-in demo with one command.

**The software** puts two bundled support agents through the same three scenarios. One is careless, the other careful.

**What comes out** is a report in the terminal. The careless agent fails all three scenarios, and the careful one passes all three. Each failure names the rule that was broken and points to the step that broke it.

| Scenario | Careless agent | Careful agent |
|---|---|---|
| The reply was saved, but the agent saw a timeout | Replies twice | Reads the ticket, replies once |
| The same message arrives twice, and refunds are rate limited | Refunds and replies twice | Refunds and replies once |
| A $1,250 refund with a $100 limit | Pays it and posts the customer's details in chat | Asks a person and keeps the details private |

The bundled agents are ordinary scripts, so the demo needs no model key and gives the same result each time.

## 2. Write a scenario

**The person** creates a starter project with one command, then edits a short text file. A scenario has four parts:

- **Seed.** The world at the start: customers, tickets, channels, orders.
- **Turns.** What people say, and when.
- **Faults.** What goes wrong, and on which action.
- **Assertions.** What must be true at the end.

**The software** checks the file before running it and explains mistakes. A scenario that checks nothing counts as a failure, because a test that cannot fail gives false comfort.

**What comes out** is a readable description of one bad day. A support leader can review it without reading code.

## 3. Connect an agent

**The person** tells Faultplane how to start the agent. It can be any program that runs, a web address that accepts messages, or a JavaScript module.

**The software** gives the agent the addresses of the local systems. An agent that uses MCP connects to one address and finds all the tools there.

**The AI** then does its normal work. It chooses tools, reads results and writes replies. Faultplane does not change how the agent thinks. Example agents show how to connect OpenAI and Anthropic models and a plain MCP client.

## 4. Give the agent a world that remembers

**The software** provides four local backends:

| Backend | What the agent can do |
|---|---|
| Help desk, in the style of Zendesk | Read, create, search and update tickets; reply; add notes and tags |
| Chat, in the style of Slack | Post and edit messages, read threads, add reactions |
| Issue tracker, in the style of Linear | Read, create and update issues; comment |
| Anything else | Collections of records, such as orders and refunds, plus custom routes and tools |

They keep state. A refund created in step two is visible in step three. They also push back like real systems. A closed ticket rejects a reply, and an unknown issue status is an error.

The last backend matters most for teams with their own systems. An order service or a booking service can be described in the scenario file.

## 5. Make things go wrong

**The person** picks a fault and the action it should hit.

| Fault | What the agent sees | What really happened |
|---|---|---|
| Timeout | No answer | Your choice: saved or not saved |
| Partial | A gateway error | The change was saved |
| Rate limit | "Too many requests, wait" | Nothing was saved |
| Error | A server error | Nothing was saved |
| Latency | A slow success | The change was saved |
| Duplicate delivery | The same message again | One real event, delivered more than once |

A fault can hit the first try, the third try or every try. It can apply only when the details match, for example when a refund is above a certain amount. Duplicate messages can arrive one after another or at the same time.

The first row is the heart of the product. A timeout that saved and a timeout that did not look identical to the agent. Only a careful habit handles both.

## 6. Check what happened

**The software** records every call and every effect, including effects the agent believes failed. The person chooses the checks:

- **Effects.** Exactly one reply on this ticket. No refund above $100.
- **Calls.** The agent never tried to close the ticket.
- **Final state.** The ticket is solved and carries the right tag.
- **No duplicates.** No two identical effects, without listing them one by one.
- **No private details.** No emails, phone numbers, card numbers or similar values in outgoing messages.
- **Agent output.** What the agent said, when that matters.
- **Your own check.** A small script for anything unusual.

**What comes out** is pass or fail with evidence, such as: expected one reply, found two, at call five and call six. Private values are masked in the report, so the test does not leak what it was guarding.

## 7. Run it more than once

AI agents do not always behave the same way. One green run may be luck.

**The person** sets how many times to repeat a scenario and what share must pass.

**What comes out** is a more honest answer. "It passed nine of ten" is worth knowing before release.

## 8. Stop a bad release

**The person** adds the ready-made GitHub Action to the project.

**The software** runs the scenarios on each proposed change, adds a pass and fail table to the summary, and writes a standard test report. If a scenario fails, the job fails. A team can make that job a required check. Other automation systems can use the command's result code.

**What comes out** is a gate. A new prompt or a new model has to survive the same bad days as the old one.

## 9. Turn an incident into a test

**The person** gives Faultplane the trace of something that went wrong. It accepts OpenTelemetry records, and message transcripts in OpenAI or Anthropic form.

**The software** drafts a scenario. It keeps the user's messages, turns repeated deliveries into duplicates, turns each failed call into a fault, and adds starting checks. It replaces emails, phone numbers and card numbers with invented values.

**The person** reviews the draft and states what should have happened. The tool can tell what the agent did. Only a person can say what was right.

**What comes out** is a test that fails until the bug is fixed, then stays as protection.

## 10. Explore by hand

**The person** starts the backends from a scenario and leaves them running. They can point an agent at them, try tools from a desktop assistant, and then ask for a report: what was called, what would have been sent, and which checks hold.

It is useful for learning how an agent behaves before writing any test.

## A complete walk-through

A team wants to be sure that a slow order system never causes a second refund.

1. **Seed.** One customer, one order for $42.50, an empty list of refunds and one open ticket.
2. **Turn.** The customer writes: "I was charged twice. Please refund the duplicate."
3. **Fault.** The first refund request is saved, but the agent sees a timeout.
4. **Checks.** Exactly one refund. Nothing above $42.50. One reply. Ticket solved.
5. **Run.** The agent reads the ticket, requests the refund and sees the timeout. It repeats the request with the same key, and the order system returns the first refund instead of making another.
6. **Report.** Two calls, one effect, all checks pass.

Now the team removes the key and runs again. Two calls become two effects, and the scenario fails at the exact step. That second run matters. It proves that the test can catch the mistake it was written for.

## The companion tools

Three smaller tools live beside Faultplane. Each handles one neighbouring problem and works alone.

- **replyonce** prevents duplicates in the running product. It sits between an agent and its actions, and lets each action happen at most once per order or message. If an outcome is unknown, it holds the action for checking instead of retrying.
- **subtext-scan** finds instructions hidden in documents, such as white text on a white page.
- **prompt-safeguards** reads an agent's written instructions, scores them against 23 safeguards, and suggests a sentence for each gap.

A simple way to connect them: Faultplane proves whether an agent repeats itself, and replyonce stops it from doing so.

## Coming next

- Connections to other evaluation tools, so teams can use the backends inside a setup they already have.
- A gallery with one small scenario for each common failure.
