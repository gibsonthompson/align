// Everything Clyde can do by voice inside Align, grouped, with something to say
// for each. Tapping an example puts it in the box to send or edit. The last
// group is what only the phone line does.

export interface Capability {
  what: string;
  say: string;
}
export interface CapabilityGroup {
  key: string;
  title: string;
  color: string;
  blurb: string;
  items: Capability[];
  wide?: boolean;
}

export const CAPABILITIES: CapabilityGroup[] = [
  {
    key: 'calendar',
    title: 'Calendar',
    color: 'var(--blue)',
    blurb: 'Book, move and clear time, and see any day.',
    items: [
      { what: 'Book a block', say: 'Put the gym on tomorrow at 6:30 for two hours' },
      { what: 'Repeat it, with an end', say: 'Lifetime Monday to Saturday, 6:30 to 8:30, through this week' },
      { what: 'Move or change a block', say: 'Move my 2 PM call to 4' },
      { what: 'Mark it done or skipped', say: 'I finished this morning’s gym' },
      { what: 'Take a block off (asks first)', say: 'Take Friday’s guitar session off' },
      { what: 'See a day or a week', say: 'What does Thursday look like?' },
      { what: 'Find open time', say: 'When am I free tomorrow afternoon?' },
      { what: 'Push a whole plan back', say: 'Push everything on the Forward Fitness launch back a week' },
    ],
  },
  {
    key: 'goals',
    title: 'Goals And Plans',
    color: 'var(--green)',
    blurb: 'Start goals and break them down to today’s steps.',
    items: [
      { what: 'Start a goal in the right sector', say: 'New goal under health: run a half marathon by October' },
      { what: 'Break it down by month, week or day', say: 'Break the half marathon into monthly milestones' },
      { what: 'Add a step, action or task', say: 'Add “sign up for the Atlanta race” under the half marathon' },
      { what: 'Rename, re-date or change a page', say: 'Make the guitar goal due March 1' },
      { what: 'Move or link pages', say: 'Put the SMS blast project under the VoiceAI Connect growth goal' },
      { what: 'Archive a page (asks first)', say: 'Archive the chess app goal' },
      { what: 'Add a note to a page', say: 'Note on the guitar goal: the pentatonic shape is clicking' },
      { what: 'Find a goal and read it back', say: 'What’s under my fitness goal?' },
    ],
  },
  {
    key: 'habits',
    title: 'Habits And Routines',
    color: 'var(--amber)',
    blurb: 'Set up habits, keep them on the calendar, check in.',
    items: [
      { what: 'Create or change a habit', say: 'Guitar 45 minutes, six days a week, in the evenings' },
      { what: 'Keep it on the calendar', say: 'Put guitar practice on my calendar every evening' },
      { what: 'Check in', say: 'I did my run today' },
      { what: 'Skip a day', say: 'Skipping guitar today' },
      { what: 'Streaks and this week', say: 'How’s my guitar streak?' },
      { what: 'Fill the week with habit sessions', say: 'Place my habits for next week' },
    ],
  },
  {
    key: 'progress',
    title: 'Progress And Measures',
    color: 'var(--violet)',
    blurb: 'Track the numbers that show a goal is moving.',
    items: [
      { what: 'Track a number', say: 'Track my weight, target 185 by June' },
      { what: 'Log it', say: 'Log 192 pounds today' },
      { what: 'Check the pace', say: 'Am I on pace for my weight goal?' },
      { what: 'What’s due and overdue', say: 'What’s due today and what’s overdue?' },
      { what: 'How everything is tracking', say: 'How am I doing this week?' },
      { what: 'What to do next', say: 'What should I work on next?' },
    ],
  },
  {
    key: 'reviews',
    title: 'Reviews And Plan Check',
    color: 'var(--red)',
    blurb: 'Keep the plan honest and realistic.',
    items: [
      { what: 'Check for overload', say: 'Am I overloaded this week?' },
      { what: 'Spot neglected parts of life', say: 'Which parts of my life am I neglecting?' },
      { what: 'Review a strategy or goal', say: 'Review my LinkedIn outreach: keep it, but shorten the messages' },
      { what: 'See what’s up for review', say: 'Which reviews are due?' },
    ],
  },
  {
    key: 'life',
    title: 'Life Setup',
    color: 'var(--pink)',
    blurb: 'Shape sectors, vision, capacity and what Align knows.',
    items: [
      { what: 'Rate a sector', say: 'Rate my fitness satisfaction a 4 out of 10' },
      { what: 'Set where a sector should go', say: 'For fitness I want to be lean and strong, training six days a week' },
      { what: 'Add an area', say: 'Add a Guitar area under hobbies' },
      { what: 'Lifestyle vision and ideal week', say: 'Add to my ideal week: no work after 7 PM' },
      { what: 'Weekly hours', say: 'I have 20 hours a week for side projects' },
      { what: 'Something to remember', say: 'Remember I train at Lifetime in the mornings' },
      { what: 'Overview of the plan', say: 'Give me an overview of my life plan' },
    ],
  },
  {
    key: 'groceries',
    title: 'Groceries',
    color: 'var(--teal)',
    blurb: 'Log trips and what ran out.',
    items: [
      { what: 'Log a trip', say: 'Did groceries at Publix today, 142 dollars' },
      { what: 'Something ran out', say: 'We’re out of eggs' },
      { what: 'What’s running low', say: 'What groceries are running low?' },
      { what: 'Spending and timing', say: 'How long do my grocery trips usually last?' },
    ],
  },
  {
    key: 'sesh',
    title: 'SESH And Work',
    color: 'var(--slate)',
    blurb: 'Reads SESH, never changes it from here.',
    items: [
      { what: 'Needle movers', say: 'What are my needle movers in SESH?' },
      { what: 'Look something up', say: 'What’s in SESH about the Caelia integration?' },
      { what: 'Session notes', say: 'What are my open session notes?' },
      { what: 'Blocks described from SESH', say: 'Book an hour for the Caelia integration tomorrow at 10' },
    ],
  },
  {
    key: 'phone',
    title: 'On The Phone Line',
    color: 'var(--text)',
    blurb: 'Call Clyde for these, plus everything above that he books into Align.',
    wide: true,
    items: [
      { what: 'Morning briefing call, every day at 9 AM', say: 'Day, goals, direction, weather and the news' },
      { what: 'Briefing any time', say: 'Give me my briefing' },
      { what: 'To-dos into SESH On Deck', say: 'Add a to-do: send Erik the pilot recap' },
      { what: 'Book time into Align', say: 'Book the gym Monday to Saturday at 6:30 through this week' },
      { what: 'Check any day', say: 'What’s on Friday?' },
      { what: 'Live web search', say: 'What time does Home Depot close?' },
      { what: 'Businesses and projects in SESH', say: 'New project under VoiceAI Connect: SMS blasts' },
      { what: 'Best next move from SESH', say: 'What’s my highest leverage move?' },
    ],
  },
];
