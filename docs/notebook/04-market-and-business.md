# Faultplane market and business

## Who has this problem

Any team whose AI agent can change something: reply to a customer, move money, open an issue, book a slot, update a record.

| Person | What they want |
|---|---|
| Agent engineer | A failing test before release, not a customer complaint after it |
| Engineering leader | A clear rule for whether a new version may ship |
| Support or operations leader | One reply, one refund, and a person for the big ones |
| Security or risk reviewer | No customer details in the wrong place |

The engineer is the first user and usually the one who chooses the tool. The engineering leader turns it into a requirement.

## The problem in published numbers

Quote these with the source and date.

- 79% of respondents said their organization had deployed an AI agent or feature that passed internal evaluations and then failed. In 45% of all responses, the most significant case reached customers. *(VentureBeat Pulse, November 2026, 107 respondents at organizations with 100 or more employees; a self-selected sample.)*
- 57% of respondents had agents in production, while 52.4% ran offline evaluations on test sets. *(LangChain State of Agent Engineering, 1,340 respondents, late 2025, as cited by Agentiqa in December 2026.)*
- 67% of surveyed United States public companies using agentic AI validate day-to-day accuracy by hand. *(KPMG, December 2026, 143 respondents, as cited by Agentiqa.)*

Together they describe a gap. Agents are acting, tests exist, and the tests often do not look at what the agent did.

## The market around it

Three groups of product surround Faultplane. Prices were published by the vendors or by review sites between October and December 2026.

**Evaluation and tracing platforms** record what an agent does and score its output. Braintrust has a free plan and a Pro plan at $249 a month. LangSmith's paid plan is $39 per seat a month. Langfuse is open source, with hosted plans from $29 a month.

**App twins** are the closest comparison. They give an agent copies of business apps and grade the final state.

| Product | What it offers | Published price |
|---|---|---|
| StateWeave | Hosted twins of about twenty apps, with fault injection | Free tier; $249 a month |
| Sandworld | Eleven hosted worlds with 449 checked tasks | Free tier; $149 or $599 a month |

**Conversation simulators** play the part of a customer, often by voice. Coval and Cekura are examples, with paid plans that start in the hundreds of dollars a month.

This is a young and crowded field. Faultplane is not alone in keeping state or injecting faults, and the sources should not claim that it is.

## Where Faultplane fits

Its position is narrow and clear.

- **It is local.** The agent, the backends and the data stay on the team's own machine or build system.
- **It is free and open.** The Apache 2.0 license allows commercial use.
- **It is focused on ambiguity.** The saved-but-timed-out case, the duplicate message and the lost response are first-class features.
- **It is a file in your project.** Scenarios sit beside the code, are reviewed like code and run in the same checks.
- **It needs no account and no model** of its own.

The hosted products are ahead on breadth. They copy more apps, provide ready-made tasks and offer a visual interface. Faultplane covers three familiar systems plus anything a team describes itself.

A fair one-line comparison: *platforms help you see and score what your agent said; Faultplane helps you prove what it did when things broke.*

They also work well together. A team can keep its tracing platform and use Faultplane as the gate for actions.

## The model today

Faultplane is free, published as a package that anyone can install, and has no paid plan or hosted service. It has no published customers.

Keeping it local is a decision, not a gap. Teams can test with their own prompts and tools without sending anything to a third party.

Its value today is threefold:

- **To teams,** a practical test for a failure that is hard to reproduce by hand.
- **To the companion tools,** a natural front door. Someone who finds a duplicate here may want replyonce to prevent it.
- **To its author,** public proof of skill in agent reliability.

## Who should try it first

The best fit is a small engineering team with a support agent that can already reply or refund. Such a team has the risk, understands the systems and can write a first scenario from memory: the last time something happened twice.

Good second groups are agencies that build agents for others and need a repeatable acceptance test, and platform teams that set release rules for many agents.

## What to say about value

Use questions rather than invented savings:

- What does it cost you when a customer is refunded twice?
- How would you know today?
- What happens to that behaviour when you change the model?

A team that cannot answer the second question is the audience.
