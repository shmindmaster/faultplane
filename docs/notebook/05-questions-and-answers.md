# Faultplane questions and answers

## The basics

**What does Faultplane do?**
It rehearses an AI agent against working copies of its business systems, breaks those systems on purpose, and checks what the agent really did.

**What kind of agent is it for?**
One that acts. If it only answers questions, other tools suit it better.

**What is the classic bug it catches?**
The double action. A confirmation goes missing, the agent retries, and the customer gets two replies or two refunds.

**Why would a good agent do that?**
Because retrying is usually right. The trouble is that "I saw an error" and "nothing happened" are not the same thing.

**Does it touch my real systems?**
No. The agent talks to local copies, so nothing is sent to anyone.

## How a test works

**What do I write?**
A short text file with four parts: the starting world, the messages, the faults, and what must be true at the end.

**Do I need to change my agent?**
Usually only the addresses it calls. It can be a program, a web service, a JavaScript module or an MCP client.

**Which systems are included?**
A help desk in the style of Zendesk, a chat in the style of Slack, an issue tracker in the style of Linear, and a flexible one for everything else.

**What if my system is not on the list?**
Describe its records and routes in the scenario. Orders, refunds and bookings work well that way.

**How is this different from mocking?**
A mock repeats a prepared answer. These backends remember, so the agent can check its own work.

**What does "committed" mean?**
The change was saved, even though the agent was told it failed.

## The faults

**Which failures can I create?**
Timeouts, lost responses, rate limits, server errors, slow answers and duplicate messages.

**Which one should I start with?**
The timeout that saved its work. It finds the most surprising bugs.

**Why are duplicate messages realistic?**
Many systems promise to deliver a notice at least once. That promise allows twice.

**What should an agent do after a timeout?**
Look before acting again, or repeat the request with the same key so the system can recognize it.

**Is reading back always enough?**
No. If the first request is still travelling, looking too early shows nothing. A key is stronger.

## The results

**How does it decide pass or fail?**
By counting effects and reading the final records. It does not use a model as a judge.

**What does a failure look like?**
Plain and specific: expected one reply, found two, with the step numbers.

**Can it catch leaked customer details?**
It catches common patterns, such as emails, phone numbers and card numbers, plus any customer values in the scenario. It can miss an address written in words.

**My agent gives different answers each time. Does that matter?**
Yes, so repeat the scenario and set the share that must pass.

**What if I forget to check anything?**
The scenario fails. An empty test is not a pass.

## The demo

**What happens in the demo?**
Two support agents face the same three bad days. The careless one fails every scenario. The careful one passes every scenario.

**What does the careful agent do differently?**
It reads before retrying, uses a key for each refund, notices repeated messages, and asks a person about large amounts.

**Is there an AI model in the demo?**
No. Both agents are scripts, which keeps the result the same for everyone. Separate examples connect real models.

## Using it with a team

**Can it block a release?**
Yes. A ready-made GitHub Action fails the job when a scenario fails.

**Can I use a real incident?**
Yes. Give it the trace and it drafts a scenario. You decide what the right outcome was.

**How does it compare with tracing platforms?**
They show and score what happened. Faultplane creates the bad day in advance and checks the actions. Many teams could use both.

**How does it compare with hosted app twins?**
Those offer more apps and a visual interface. Faultplane is local, free and open source.

**What does it cost?**
Nothing. It uses the Apache 2.0 license.

## The bigger picture

**What are the companion tools?**
One prevents duplicate actions in live use, one finds hidden instructions in documents, and one scores the written safeguards in a prompt.

**Does passing mean my agent is safe?**
It means the agent handled the situations you wrote down. Add a scenario whenever you think of a new one.

**What is the main lesson?**
Do not ask the agent what it did. Give it a world that remembers, and count.
