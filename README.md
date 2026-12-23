# Align

Gibson's personal life operating system. Every part of his life, from the five-year vision down to today's action, is its own page that links to everything it touches.

## Stack

- Next.js (App Router, TypeScript) on Vercel, installed as a PWA, desktop first
- OpenAI for the brain, called only from the server
- Supabase: the shared Detail Pro project. Every table, view and function is prefixed `align_`
- The browser never talks to the database. Every read and write goes through the server with the service key, behind a PIN session

## Environment (Vercel)

| Name | What it is |
| --- | --- |
| `SUPABASE_URL` | Detail Pro project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Detail Pro service role key |
| `ALIGN_PIN` | 4 to 12 digits. Changing it signs every device out |
| `OPENAI_API_KEY` | Powers the brain |
| `ALIGN_BRAIN_MODEL` | Optional. Defaults to `gpt-5.6` |
| `ALIGN_RECEIPT_MODEL` | Optional. The model that reads grocery receipts. Defaults to the brain model |

## Database

Migrations live in `supabase/migrations` and are already applied to Detail Pro:

- `0010_align_groceries.sql`: grocery trips and their items (saved in one step by `align_grocery_save`), top-up trips, the day the food ran out, and the private `align-receipts` bucket for receipt photos
- `0001_align_init.sql`: sectors (9 defaults plus 51 areas), nodes (the tree), links (any to any, both directions), notes, activity (written by triggers), pins, recents, the PIN gate, the object view, breadcrumbs, children, links and search functions
- `0002_align_tree_ops.sql`: sector counts, archive or restore a page with its branch, move a page with its branch
- `0003_align_brain.sql`: done criteria, effort, cadence and actionable on pages; the brain's conversation per page; facts it learns about Gibson
- `0004_align_chatgpt.sql`: OAuth clients, codes and tokens for the ChatGPT connection; marks history rows written by ChatGPT
- `0008_align_block_sectors.sql`: blocks remember whether their sector was guessed from the title and notes or picked by hand
- `0007_align_habits_measures.sql`: habits (a schedule on a page) with daily check-ins, measures (numbers over time, for a goal) with entries, and finishing a calendar block checks in its habit
- `0006_align_calendar.sql`: calendar blocks (a time slot, optionally for a page), their history on the page, and finishing a block finishes its action
- `0005_align_months_weeks_events.sql`: Month and Week page kinds (end dates fill themselves in), event date, location, cost and link on any page, shifting a plan's dates, and ended weeks no longer counting as overdue

## Groceries

The Groceries page: scan a receipt (one to four photos of it) and OpenAI reads every line into items with categories; review and fix anything before saving, or add a trip by hand. It shows spending by week and month against a weekly budget, where the money goes, what gets bought most and its price changes, and how long a full trip of food lasts (from the day it ran out, or the gap to the next full trip). Pick a set shopping day and it warns when the food will run out first. ChatGPT gets `get_groceries`, `log_grocery_trip` and `mark_food_ran_out`.

## How It Should Feel

- **One screen.** On a computer every page fits the window. Only a long list scrolls, inside its own box (`app/compact.css`, the `.content.fit` layout).
- **Not a maze.** One bar across the top (`components/TopNav.tsx`): sectors first, each opening to everything in it. A page shows what is inside it two levels deep (`components/ChildrenSection.tsx`), so nothing has to be opened to see what it holds.
- **Words people say.** Kinds have plain names on screen (`lib/kinds.ts`: 5-Year Goal, Game Plan, Routine, To-Do, Part). The database and ChatGPT keep the original type keys.
- **Real examples.** Empty boxes show an example from Gibson's life, picked by sector and kind (`lib/examples.ts`). Never "Enter a title".
- **The AI follows the same rules.** `lib/plain.ts` goes into the prompts for the in-app AI, ChatGPT and Clyde.

## The Brain

Every sector and page has a brain panel (`lib/brain.ts`). It reads the whole path above the page, the pages already under it and the facts it knows, then either asks what only Gibson can answer (with tap-to-pick options) or proposes the next, more specific layer with a done criterion and effort on each. Accepted proposals become real pages; "Keep Going" opens one and runs the brain again, until a step passes the actionable test: one sitting, a verb, the exact object, a method, a measurable finish.

RLS is on for every `align_` table with deny-all policies for `anon` and `authenticated`. Functions can only be called by `service_role`.

## Build Phases

1. Skeleton of a life plus the brain (this): login, sectors and areas, five-plus levels of pages, links, notes, history, search, quick switcher, the planning brain
2. Vision and assessment
3. Deeper reverse engineering: realism checks on timelines and effort
4. Habits and measures (built): schedules, check-ins, streaks, placing habit sessions on the calendar, measures with charts and goal progress, ChatGPT tools for all of it. Nutrition and the Forward Fitness link build on this next
5. Calendar: day (15-minute slots), week and month views, drag to create, move and resize, To Schedule, time by sector, ChatGPT time slots (built). Still to come: auto-scheduling, habit slots, Google Calendar sync
6. Vision board, gallery and the HQ import
7. Reviews
8. Today dashboard and Clyde
