# How to use these sources

Faultplane tests AI agents that take real actions, such as sending a reply or issuing a refund. It gives the agent working local copies of its business systems, makes those systems fail in realistic ways, and counts what the agent actually did.

Faultplane is a working product built by Sarosh Hussain. All examples use made-up data: a fictional shopper, Jordan Rivera, and a fictional online store.

## Audiences

- **Engineers building agents.** They care about retries, duplicates and tests that run on every change.
- **Support and operations leaders.** They care about customers getting one answer and one refund.
- **Technical leaders.** They care about knowing whether a new version is safe to ship.
- **General audience.** The story of a refund that happened twice.

## Tone

Direct, practical and a little dry. Explain a technical term once, then use the plain word.

## Lead with

1. The double refund: a message was lost, a sensible retry followed, and the money left twice.
2. The timeout that lied: the agent saw a failure, but the work had been saved.
3. Two agents, same three situations: the careless one fails all three and the careful one passes all three.
4. Count effects, not words: what the agent says it did does not matter.

## Leave out

- Setup steps, hosting and project history.
- Claims about real customers or real savings. There are none to report.
- Any suggestion that Zendesk, Slack or Linear endorses Faultplane. It imitates the public shape of their interfaces for testing.
- Any claim that passing tests makes an agent safe. A scenario only covers what somebody thought to write.

## Names and how to say them

| Name | Say it | Meaning |
|---|---|---|
| Faultplane | "FAULT-plain" | The product: a layer where faults happen on purpose |
| Backend | "BACK-end" | A local copy of a business system |
| Scenario | "sih-NAIR-ee-oh" | One test: a starting state, a conversation, faults and checks |
| Effect | "ih-FEKT" | One thing the agent changed, such as a reply |
| MCP | "M-C-P" | A common standard for giving AI assistants tools |
| CI | "C-I" | The automatic checks that run when code changes |

## Eight prompts to paste

1. **Short video, general audience.** "Tell the story of the double refund. Show the lost message as a letter that never arrives."
2. **Explainer video, whiteboard style, support leaders.** "Explain why 'it timed out' does not mean 'it did not happen'. No app screens."
3. **Immersive audio, agent engineers.** "Discuss how to test an agent when failures are ambiguous. Spend most of the time on state."
4. **Brief audio, executives.** "In two minutes, explain why an agent that sounds right can still act twice."
5. **Slide deck, technical leaders.** "Present Faultplane as an engineering case study: stateful backends, faults, effects and checks."
6. **Infographic, engineers.** "Compare the careless and careful agents across the three demo scenarios. Use only facts in the sources."
7. **Comic, general audience.** "Two robot support agents get the same refund request on a day when everything breaks."
8. **Quiz, new agent developers.** "Test which habit prevents each problem: reading back, using a key, waiting, or asking a person."

## The rule that matters most

Do not invent numbers, screens, quotes, customers, results or promises. If a figure is not in these sources, leave it out. Items under "Coming next" are plans, not features.
