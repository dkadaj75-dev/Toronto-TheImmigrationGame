# The designer's tools

Run `npm run dev` and open http://localhost:5173/tools/assets.html; the strip at the top leads to the others. Each tool
edits files in `data/`, and a running game picks the change up within two seconds.

| Tab | What it is for | Writes |
|---|---|---|
| Assets | furniture and other things: price, size, model, what one can do with it, where one sits, steam, moving parts | `assets.json` |
| Interactions | actions: needs and skills, time, cost, what is in the hands, what is left behind | `interactions.json` |
| Tuning | every number: needs, clock, light, fences, phone, work, clicking | `tuning.json`, `stats.json`, `loading.json` |
| Map | rooms, walls, fences, doors, furniture; public places with their crowd and staff | `maps/*.json` |
| Animations | which movement belongs to which state, the marker, how long sitting down takes | `tuning.json` |
| Quests | quests: when they start, when they are done, what they give | `quests.json`, `simstate.json` |
| First Steps | the opening: one step at a time, what appears when, how fast side quests follow | `guide.json`, `tuning.json` |
| Career | visas and jobs | `visas.json`, `jobs.json` |
| Finance | bills, rent, happiness | `finance.json`, `bills.json`, `happiness.json` |
| Behavior | free will: what matters how much, with a live ranking | `behavior.json` |
| Social | people, friendship levels, what one can say to whom, speech bubbles | `npcs.json`, `social.json` |
| Theme | colours, fonts, shapes and places of the screen | `theme.json` |
| Events | dilemmas and random events with their choices | `events.json` |
| Endings | achievements and endings | `progress.json` |
| System | title screen, credits, notifications, saves | `title.json`, `notifications.json`, `save.json` |

How they are built: an inline script with the editor's logic, exposed as `window.<Tool>` so that tests can drive it, and a
separate module script for anything that needs three.js or the game's own code. New cards use `fields.js`
(`window.FieldKit`). Tests: `test/*.test.mjs` and `tools/*.test.mjs`.
