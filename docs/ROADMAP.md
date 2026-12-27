# Roadmap

Ideas and planned work that aren't built yet. Each item says what it is, why, and roughly how it could work. Nothing here is a promise or a date.

## Meals and staples

### No-brain meals

Functionality to define and track stock of fallback and low effort meals beyond planned recipes. Keep it small: this is an easy place for a household app to grow without end.

### Smarter staples

Today a staple is an ingredient name the household marks as always kept at home, matched by its exact name against recipes and left off the list. The household says once, per name, whether an ingredient is a staple. The weekly check-in then asks whether the staples this week's meals use are stocked.

Track how often each staple or pantry item is added to a shopping list, and over time use the average gap between adds to know when it is probably running low. The check-in could then suggest the staples that are likely due, even when no meal this week uses them.

## Chores and maintenance

### Choose how chores are assigned

Today an adult picks who does each chore by hand. Let each household choose how chores get their person, per chore or for the whole household:

- **By hand**, as now.
- **Taking turns**: a rotation through picked people, moving on each time the chore comes up (or each week).
- **Fair share**: the app spreads chores so everyone's load (counted in time or effort per chore) stays even, and kids can get only chores marked as fine for them.
- **First come**: nobody is picked; whoever ticks it off first gets the credit.

The server already answers with an assignee for each time a chore comes up, not only for the chore, so rotations can give each time its own person without changing the app's screens. Google Calendar would then get one event per time instead of one repeating event, for the next few weeks, topped up when the app is opened.

### Letters by email

A photo of a letter can already become chores and calendar events. Let people forward an email from school the same way. The reading (`apps/server/src/ai/letter.ts`) already takes plain text, and the check screen doesn't mind where the letter came from; what's missing is a way for a server to receive mail, and somewhere for a letter to wait until someone checks it.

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

## Smart home

### Home controls through Home Assistant

Optional controls for lights, scenes and other devices, without Google Home, Apple Home or any vendor cloud. Many privacy-minded households already run [Home Assistant](https://www.home-assistant.io/) on their own network, and it already talks to most devices locally, so Homefarer can connect to it instead of to each manufacturer.

How it could work:

- The household owner turns it on in Household settings by entering the Home Assistant address (such as `http://homeassistant.local:8123`) and a long-lived access token made in Home Assistant for Homefarer.
- The Homefarer server talks to Home Assistant's local REST and WebSocket APIs. Nothing goes through a vendor cloud, and the token is stored on the server only, never sent to the apps.
- Lights, scenes and chosen devices show in the Living room: switch on and off, dim, and run a scene. The owner picks which entities are shown, so nothing appears by surprise.
- Later the controls could follow the rooms, such as the kitchen lights in the Kitchen.
- When it isn't set up, the panel is hidden and nothing changes for anyone.

Alternatives for later, for households without Home Assistant:

- Direct local APIs for a few common brands, such as Philips Hue, Shelly, LIFX and TP-Link Kasa.
- A built-in Matter controller, so devices can be paired with Homefarer itself.

Not planned for now.
