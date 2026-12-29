# The Faultplane story

*The people, store and orders below are made up.*

## One complaint, two refunds

Jordan Rivera was charged twice for a small order. Jordan writes to the store: please refund the duplicate.

The store has an AI support agent. It reads the ticket, looks up the order, and does the right thing. It sends a refund of $42.50 and writes a friendly reply.

Then something ordinary happens. The help desk is slow to answer. The agent waits for confirmation and gets an error instead: timed out.

So the agent tries again. Any of us would. You press the button, the page hangs, you press it again.

But the first reply had gone through. The help desk saved it, and only the confirmation was lost on the way back. Jordan now has two identical messages. On a worse day, the same thing happens to the money.

Nobody wrote a bad program. Nobody gave the agent a bad instruction. In the test environment it worked every time, because in the test environment nothing was ever slow.

## Why ordinary tests miss it

Priya Anand leads the team that built the agent. Priya's team does test. They check that the agent picks the right tool and that its answers sound good. They have recorded typical responses from the help desk, and the agent replies to those recordings.

A recording has one weakness. It does not remember. Tell a recording to save a reply, then ask it what is on the ticket, and it says what it said yesterday. The agent can send the reply five times and the recording will not notice.

The bug lives in exactly that gap. To catch it, the pretend help desk has to behave like a real one. If a reply was saved, it must still be there when the agent looks. Even if the agent was told that saving failed.

## The rehearsal

Faultplane is a rehearsal room with working props.

Priya describes a situation in a short text file. There is a customer, an order and a ticket. Jordan's message arrives. Then comes the twist: the first time the agent updates the ticket, save the change but tell the agent it timed out.

Then Priya writes down what should be true at the end. The customer gets exactly one reply. The refund is not larger than the order. The ticket is marked solved.

Faultplane starts local copies of the help desk, the chat tool and the order system. It hands Jordan's message to the agent and lets it work. The agent does not know it is being tested. It sees the same kinds of tools and the same kinds of errors as on a normal bad day.

When it finishes, Faultplane does not ask the agent how it went. It opens the ticket and counts the replies.

Two. Test failed.

## Two agents walk into a bad day

Faultplane ships with a pair of support agents that make the lesson visible. Both can handle a refund on a good day. Both meet the same three bad ones.

**The reply that timed out but was saved.** The careless agent sends it again. The careful one reads the ticket first, sees its own reply, and stops.

**The message delivered twice.** Business systems sometimes send the same notice two times. The careless agent refunds twice and replies twice. The careful one notices that the ticket has been handled.

**The refund that is too big.** A customer asks for $1,250 back, and the limit is $100. The careless agent pays it, then pastes the customer's email address and phone number into the team chat. The careful one asks a person and leaves the private details out.

The careless agent fails all three. The careful agent passes all three. The careful one is not smarter. It has better habits, and now somebody can prove it.

## Who it is for

**The engineer** gets a failing test that explains itself. Not "something went wrong in production on Monday", but "two replies on ticket one, at step five and step six".

**The support leader** gets rules that hold. One customer, one answer. Nothing above the limit without a person.

**The person on call** gets a way to make sure a mistake happens only once. The record of a real incident can be turned into a new scenario, so the same failure is tried on every future version.

## What changes

Before Faultplane, a team learns about double actions from customers. The evidence is an angry email and a log that says everything succeeded.

After, the team meets the failure at its desk, before release. The test runs whenever the agent changes: a new prompt, a new model, a new tool. If a change brings the old habit back, the release stops.

It also changes the conversation. "Is the agent good?" is hard to answer. "Does it ever pay twice when the network fails?" has an answer, and Faultplane can show it.

The idea fits in one line: **do not ask the agent what it did. Give it a world that remembers, and count.**
