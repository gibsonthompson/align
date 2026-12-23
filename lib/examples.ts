import type { NodeType } from '@/lib/types';

// The example text shown in empty boxes. Real things from Gibson's life, picked
// by the sector and the kind of page, so a blank box always shows what a good
// answer looks like there. Never generic ("Enter a title").

interface SectorExamples {
  fiveYear: string;
  oneYear: string;
  ninetyDay: string;
  plan: string;
  trial: string;
  project: string;
  part: string;
  small: string;
  routine: string;
  todo: string;
  month: string;
  week: string;
  done: string; // how you know it is finished
  doneTodo: string;
  note: string;
  number: string;
  unit: string;
  place: string;
  link: string;
  now: string;
  want: string;
  area: string;
}

const BUSINESS: SectorExamples = {
  fiveYear: 'VoiceAI Connect runs without me on support calls',
  oneYear: '100 agencies paying for VoiceAI Connect',
  ninetyDay: 'Sign 10 new VoiceAI Connect agencies by March 31',
  plan: 'Send every med spa a live demo built from its own website',
  trial: 'Email 200 med spas in Atlanta for 3 weeks',
  project: 'Rebuild the CallBird website',
  part: 'Google Reviews',
  small: 'Get Toro its first 5 Yelp reviews',
  routine: 'Email 20 med spas every weekday at 9 AM',
  todo: 'Email 20 med spas in Alpharetta',
  month: 'January: 5 agencies on the free trial',
  week: 'Dec 28 to Jan 3: Atlanta med spas',
  done: '10 agencies on a paid plan by March 31',
  doneTodo: '20 emails sent and logged in SESH',
  note: 'Eduardo said dumpster drop-offs are slow until February',
  number: 'Google reviews',
  unit: 'reviews',
  place: 'Zoom, or 123 Main St, Gainesville GA',
  link: 'https://myvoiceaiconnect.com/calculator',
  now: 'Building every day, but most weeks have no new sales calls.',
  want: '5 sales calls a week, 10 new agencies a quarter, support handled without me.',
  area: 'Client Work',
};

const SETS: Record<string, SectorExamples> = {
  business: BUSINESS,
  finance: {
    ...BUSINESS,
    fiveYear: 'Work is a choice, not a bill',
    oneYear: 'Six months of expenses saved',
    ninetyDay: 'Put away $1,500 by March 31',
    plan: 'Move money to savings the day each Stripe payout lands',
    trial: 'No eating out on weekdays for 30 days',
    project: 'Move business banking to Stripe',
    part: 'Subscriptions to cancel',
    small: 'Cancel 3 subscriptions I never open',
    routine: 'Check the Money app every Sunday at 7 PM',
    todo: 'Cancel the unused Canva seat',
    month: 'January: groceries under $500',
    week: 'Dec 28 to Jan 3: list every subscription',
    done: '$5,000 in savings by June 1',
    doneTodo: 'Cancelled, with the confirmation email saved',
    note: 'Stripe payouts land two days later over the holidays',
    number: 'Savings',
    unit: '$',
    place: 'US Bank, Gainesville',
    link: 'https://dashboard.stripe.com',
    now: 'Money comes in, but I only look at it when something is due.',
    want: 'Bills on autopilot, savings growing every month, no surprises.',
    area: 'Taxes',
  },
  health: {
    ...BUSINESS,
    fiveYear: 'Lean, strong and pain free at every checkup',
    oneYear: 'Run a half marathon in under 2 hours',
    ninetyDay: 'Bench 225 for 5 reps by March 31',
    plan: 'Train at Lifetime before work so the day cannot take it',
    trial: '1 gram of protein per pound, every day for 4 weeks',
    project: 'Train for the Atlanta half marathon',
    part: 'Long runs',
    small: 'Run 3 miles without stopping',
    routine: 'Lifetime, Monday to Saturday, 6:30 to 8:30 AM',
    todo: 'Sign up for the Atlanta half marathon',
    month: 'January: 4 lifts and 2 runs a week',
    week: 'Dec 28 to Jan 3: one 5-mile run',
    done: 'Bench 225 for 5 clean reps by March 31',
    doneTodo: 'Registered, and the race is on my calendar',
    note: 'Left knee felt tight after mile 4',
    number: 'Body weight',
    unit: 'lb',
    place: 'Lifetime Fitness',
    link: 'https://www.atlantatrackclub.org',
    now: 'Lifting most mornings, eating whatever is around.',
    want: 'Six training days a week, protein hit daily, 7 hours of sleep.',
    area: 'Running',
  },
  recreation: {
    ...BUSINESS,
    fiveYear: 'Walk into any rock jam and hold my own',
    oneYear: 'Play 10 full rock songs from memory',
    ninetyDay: 'Play a full 12-bar blues jam with someone by March 31',
    plan: 'Learn theory through songs I already like',
    trial: 'Practice before breakfast for 2 weeks',
    project: 'Write and record one original riff song',
    part: 'The solo',
    small: 'Learn one full rock song start to finish',
    routine: 'Guitar, 45 minutes, six evenings a week',
    todo: 'Play a 12-bar blues in A at 80 BPM, 3 clean times',
    month: 'January: minor pentatonic in all 5 positions',
    week: 'Dec 28 to Jan 3: first song, verse and chorus',
    done: 'Play the whole song at full speed, 3 times, no mistakes',
    doneTodo: '3 clean run-throughs in a row at 80 BPM',
    note: 'Pentatonic box 1 is finally clicking in G',
    number: 'Songs I can play start to finish',
    unit: 'songs',
    place: 'Guitar Center jam night, Atlanta',
    link: 'https://www.songsterr.com',
    now: 'I can play riffs, but not one full song.',
    want: 'Ten full songs and a jam with friends every month.',
    area: 'Golf',
  },
  relationships: {
    ...BUSINESS,
    fiveYear: 'A close circle I see every week',
    oneYear: 'One trip with my closest friends',
    ninetyDay: 'See a friend in person every week through March',
    plan: 'Turn things I already do into things we do together',
    trial: 'Join a run club for 4 weeks',
    project: 'Plan the Falcons game weekend',
    part: 'Guest list',
    small: 'Have one friend over for dinner',
    routine: 'Dinner with family, every other Sunday at 5 PM',
    todo: 'Text two friends about Saturday',
    month: 'January: one dinner out with friends',
    week: 'Dec 28 to Jan 3: New Year plans',
    done: '12 Fridays out with friends by March 31',
    doneTodo: 'Both texted, plan set for Saturday',
    note: 'His birthday is March 9, he wants new golf clubs',
    number: 'Times I saw a friend',
    unit: 'times',
    place: 'Downtown Gainesville square',
    link: 'https://www.atlantafalcons.com/schedule',
    now: 'Mostly working. I see people when they reach out first.',
    want: 'Friends every week, family often, one real plan every weekend.',
    area: 'Friends From School',
  },
  growth: {
    ...BUSINESS,
    fiveYear: 'Speak to a room of 500 without notes',
    oneYear: 'Read 12 books and use one idea from each',
    ninetyDay: 'Finish 3 books by March 31',
    plan: 'Listen on every drive instead of scrolling',
    trial: 'No phone for the first hour, 2 weeks',
    project: 'Learn to sell on camera',
    part: 'Chapter 3',
    small: 'Read one book cover to cover',
    routine: 'Read 20 pages before bed, every night',
    todo: 'Read chapters 1 to 3 of The Mom Test',
    month: 'January: one book finished',
    week: 'Dec 28 to Jan 3: 100 pages',
    done: '3 books finished, one page of notes on each',
    doneTodo: 'Chapters read, 5 lines of notes saved here',
    note: 'Ask about the last time it happened, not what they would do',
    number: 'Pages read',
    unit: 'pages',
    place: 'Hall County Library, Gainesville',
    link: 'https://www.audible.com',
    now: 'I learn while building, nothing on purpose.',
    want: 'One book a month and one new skill a quarter.',
    area: 'Public Speaking',
  },
  mind: {
    ...BUSINESS,
    fiveYear: 'Calm on the busiest day of the year',
    oneYear: 'A morning I look forward to, every day',
    ninetyDay: '60 mornings outside before my phone by March 31',
    plan: 'Get outside before I open a screen',
    trial: 'Laptop shut at 8 PM for 3 weeks',
    project: 'Set up a morning I like',
    part: 'Evenings',
    small: 'Go a full Saturday without email',
    routine: 'Barefoot in the grass, 6:00 to 6:30 AM, every day',
    todo: 'Move the phone charger out of the bedroom',
    month: 'January: 25 mornings outside',
    week: 'Dec 28 to Jan 3: outside before 7 every day',
    done: '60 mornings outside before looking at my phone',
    doneTodo: 'Charger lives in the kitchen',
    note: 'Slept better the nights I closed the laptop by 8',
    number: 'Mornings outside',
    unit: 'mornings',
    place: 'Back yard',
    link: 'https://www.insighttimer.com',
    now: 'Head is on work from the minute I wake up.',
    want: 'Slow mornings, work off by 8, one full day off a week.',
    area: 'Mornings',
  },
  environment: {
    ...BUSINESS,
    fiveYear: 'Own a house with land in North Georgia',
    oneYear: 'A home office I never want to leave',
    ninetyDay: 'Desk, lights and chair done by March 31',
    plan: 'Fix one room at a time, all the way',
    trial: 'Clean for 10 minutes every night for 2 weeks',
    project: 'Set up the home office',
    part: 'Lighting',
    small: 'Clear out the garage',
    routine: 'Groceries every Sunday at 11 AM',
    todo: 'Order a monitor arm for the desk',
    month: 'January: office finished',
    week: 'Dec 28 to Jan 3: garage cleared',
    done: 'Garage empty enough to park in',
    doneTodo: 'Ordered, arriving before the weekend',
    note: 'The desk needs to be at least 60 inches wide',
    number: 'Rooms finished',
    unit: 'rooms',
    place: 'Home Depot, Gainesville',
    link: 'https://www.zillow.com/gainesville-ga',
    now: 'It works, but nothing is set up on purpose.',
    want: 'Clean desk, food in the fridge, a place I like having people over.',
    area: 'Car',
  },
  experiences: {
    ...BUSINESS,
    fiveYear: 'Been to 20 countries',
    oneYear: 'Two weeks in Italy',
    ninetyDay: 'Book the Italy flights by March 31',
    plan: 'Pick the dates first, then plan around them',
    trial: 'One new place every weekend for a month',
    project: 'Two weeks in Italy, September',
    part: 'Flights and hotels',
    small: 'Hike Blood Mountain',
    routine: 'One new place every other Saturday',
    todo: 'Check Atlanta to Rome flights for September',
    month: 'January: dates picked, passport renewed',
    week: 'Dec 28 to Jan 3: compare flight prices',
    done: 'Flights and first hotel booked, days blocked off',
    doneTodo: '3 flight options saved here with prices',
    note: 'Late September is cheaper and less crowded',
    number: 'New places visited',
    unit: 'places',
    place: 'Blood Mountain, Blairsville GA',
    link: 'https://www.google.com/travel/flights',
    now: 'I talk about trips more than I book them.',
    want: 'One big trip a year and something new every month.',
    area: 'Concerts',
  },
};

export function examplesFor(sectorSlug: string | null | undefined): SectorExamples {
  return SETS[sectorSlug ?? ''] ?? BUSINESS;
}

// Marks an example as one, so it never reads like something already written.
export const like = (s: string) => `Like: ${s}`;

// The example for a page of this kind, in this sector.
export function exampleTitle(type: NodeType, sectorSlug: string | null | undefined): string {
  const e = examplesFor(sectorSlug);
  const map: Record<NodeType, string> = {
    vision: e.fiveYear,
    milestone: e.oneYear,
    objective: e.ninetyDay,
    strategy: e.plan,
    experiment: e.trial,
    month: e.month,
    week: e.week,
    commitment: e.routine,
    action: e.todo,
    task: e.todo,
    project: e.project,
    phase: e.part,
    micro_goal: e.small,
  };
  return map[type];
}
