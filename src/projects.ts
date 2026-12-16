export const projects = [
  {
    slug: 'darts-vs-squirts',
    title: 'Darts vs Squirts',
    kind: 'games',
    genre: 'Multiplayer arena game',
    alt: 'Two tiny toy rivals sprint across a kitchen counter with foam darts and water jets.',
    headline: 'The kitchen is a battleground.',
    blurb: 'Pick a toy, bring a flying companion and settle the score with foam darts or a well-aimed splash.',
    story: 'A countertop becomes high ground. A stack of dishes becomes cover. Play side by side in split screen, host a room for friends or take on bots in a house built for much bigger people.',
    status: 'Early Access coming soon',
    link: { label: 'Wishlist on Epic Games Store', href: 'https://store.epicgames.com/p/darts-vs-squirts-81f764' },
  },
  {
    slug: 'lacuna',
    title: 'Lacuna',
    kind: 'web',
    genre: 'Journaling app',
    alt: 'A small riverside city surrounded by the forested cliffs of Lacuna.',
    headline: 'A city built from your days.',
    blurb: 'A private journal where each page lights up a building in a river valley.',
    story: 'Write a few lines, add a photo, then come back by following the river to the window you lit. You can explore an example city before you write your first page.',
    status: 'Web app',
    link: { label: 'Open Lacuna', href: 'https://lacuna.quietatlas.io/' },
  },
  {
    slug: 'kings-search',
    title: 'The King’s Search',
    kind: 'games',
    genre: 'Co-op deckbuilder',
    alt: 'Two adventurers look across a wooded gorge toward the lights of a mountain castle.',
    headline: 'A quest that fits between plans.',
    blurb: 'A co-op deckbuilder for friends who rarely have the same evening free.',
    story: 'Choose a class and chart a path to the missing princess. Build your deck a few turns at a time, then meet friends on the map for a shared battle. Once you find her, decide whether to bring her home or risk another encounter. Play solo or with up to three friends in your browser.',
    status: 'Playable prototype',
    link: { label: 'Play in browser', href: 'https://kings-search.quietatlas.io/' },
  },
  {
    slug: 'sunny-nails-spa',
    title: 'Sunny Nails & Spa',
    kind: 'web',
    genre: 'Salon website',
    alt: 'Sunny Nails & Spa’s homepage with online booking and service information.',
    headline: 'From the first visit to the first appointment.',
    blurb: 'An online home for a local salon, with a clear path from browsing services to booking a visit.',
    story: 'Our first client website brings the warmth of the salon to a small screen. Visitors can compare prices, find answers to common questions and book a time or call the salon directly.',
    status: 'Website',
    link: { label: 'Visit website', href: 'https://sunnynailsspa.com/' },
  },
  {
    slug: 'bullet-well',
    title: 'Bullet Well',
    kind: 'games',
    genre: 'Arcade platformer',
    alt: 'A frantic climb up a brick well as glowing ricochets bounce between its walls.',
    headline: 'Every shot comes back around.',
    blurb: 'Climb an endless well while dodging the chaos you just set in motion.',
    story: 'Enemies creep up the walls, and every ricochet adds another obstacle to the climb. A clear path can disappear in a split second. Try again for a little more height on Windows, Linux or Android.',
    status: 'Available now',
    link: { label: 'Download on itch.io', href: 'https://quietatlas.itch.io/bullet-well' },
  },
  {
    slug: 'for-tomorrow',
    title: 'For Tomorrow',
    kind: 'games',
    genre: 'Real-time strategy',
    alt: 'A lone figure looks across a sprawling industrial city in the first light of dawn.',
    headline: 'An entire civilization for one human life.',
    blurb: 'A single-player strategy game set inside the human body.',
    story: 'Beyond the city walls, a girl named Eleanor is fighting for another day. Inside, entire communities are working to give it to her. Lead the people who keep her world alive, one shift at a time.',
    status: 'Coming soon',
    link: null,
  },
];

export type Project = typeof projects[number];

export function projectPath(project: Project) {
  return '/' + project.kind + '/' + project.slug;
}

export function artwork(project: Project) {
  return '/images/work/' + project.slug + '.webp';
}
