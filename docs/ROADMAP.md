# Roadmap

Ideas and planned work that aren't built yet. Each item says what it is, why, and roughly how it could work. Nothing here is a promise or a date.

## Chores and maintenance

### Choose how chores are assigned

Today an adult picks who does each chore by hand. Let each household choose how chores get their person, per chore or for the whole household:

- **By hand**, as now.
- **Taking turns**: a rotation through picked people, moving on each time the chore comes up (or each week).
- **Fair share**: the app spreads chores so everyone's load (counted in time or effort per chore) stays even, and kids can get only chores marked as fine for them.
- **First come**: nobody is picked; whoever ticks it off first gets the credit.

The server already answers with an assignee for each time a chore comes up, not only for the chore, so rotations can give each time its own person without changing the app's screens. Google Calendar would then get one event per time instead of one repeating event, for the next few weeks, topped up when the app is opened.

### More from chores

- Show "Done" in Google Calendar too, by changing that one time of the repeating event.
- Reminders (notifications) when a chore is due or missed.
- Chores that repeat "a while after it was last done" (change the filter 3 months after the last change), not only on fixed days.
- A history per chore: who did it when, and the comments, for maintenance records such as the boiler or the car.

## AI

### Choose the AI model per kind of task

Today every AI feature uses one model: `AI_MODEL` (with `AI_PROVIDER=anthropic` it defaults to `claude-opus-5-5`). Some tasks need the most capable model, and others are light enough that a faster, cheaper one does just as well. Let each group of AI uses run on its own model.

Suggested groups:

| Group | AI uses | Suggested model |
| --- | --- | --- |
| Recipes | Recipe import and rewrite from web pages and PDFs (prep first, mise en place, amounts), and any future recipe generation | Most capable available, such as Opus |
| Assistant | Weekly check-in, Home add box chat, list checks | Mid tier, such as Sonnet |
| Light | "Food for thought", tag ideas on the recipe check screen, other short suggestions | Fast tier, such as Sonnet or Haiku |

How it could work:

- One setting per group in `.env`, such as `AI_MODEL_RECIPES`, `AI_MODEL_ASSISTANT` and `AI_MODEL_LIGHT`. Each group falls back to `AI_MODEL`, and then to the provider's default, so existing setups keep working unchanged.
- Optionally, a household admin can change the model per group in a new AI section of the Household settings, within the models the instance allows. The server setting stays the default.
- The same checks as today apply per group. With `AI_PROVIDER=anthropic`, a non-Claude model name is ignored with a warning and the group falls back. With `AI_PROVIDER=openai-compatible`, each group can name a different local model, such as a small one for "Food for thought" and a larger one for recipe import.
- The server log and the "why the AI didn't answer" messages name the group and the model that was used.
- Later, a group could also use its own provider (for example recipes on Claude, light tasks on a local model), but one provider for all groups is enough to start.
