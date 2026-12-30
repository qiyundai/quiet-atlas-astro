export const projects = [
  {
    slug: 'trashy-stryeet',
    title: 'Trashy StrYEET',
    kind: 'games',
    genre: 'Co-op party game',
    alt: 'Three grinning robots on their garbage route beneath the Trashy StrYEET logo.',
    blurb: 'The garbage truck keeps moving. Draw circles with your mouse or the right stick to swing a bag, then let go to fling it into the truck. Too far behind? Throw it to a friend up ahead.',
    status: 'Coming soon',
    link: { label: 'Follow on Instagram', href: 'https://www.instagram.com/quietatlas_dev/' },
  },
  {
    slug: 'darts-vs-squirts',
    title: 'Darts vs Squirts',
    kind: 'games',
    genre: 'Multiplayer arena game',
    alt: 'Two tiny toy rivals sprint across a kitchen counter with foam darts and water jets.',
    blurb: 'A third-person party shooter played at toy height. Pick a side in a foam-dart and water fight that spills out of the kitchen and onto a construction site high above the city.',
    status: 'Windows · Early Access',
    link: { label: 'Play on Epic Games Store', href: 'https://store.epicgames.com/p/darts-vs-squirts-81f764' },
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
    blurb: 'A cooperative roguelike deckbuilder for one to four players. Track the convoy carrying the missing princess, intercept it before the border and get her home.',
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
    blurb: 'An endless arcade climb with a broken arm, a gun that fires on its own and a very good chance the next bullet you meet is yours.',
    status: 'Available now',
    link: { label: 'Download on itch.io', href: 'https://quietatlas.itch.io/bullet-well' },
  },
  {
    slug: 'for-tomorrow',
    title: 'For Tomorrow',
    kind: 'games',
    genre: 'Real-time strategy',
    alt: 'A lone figure looks across a sprawling industrial city in the first light of dawn.',
    blurb: 'A single-player real-time strategy game about the people living inside Eleanor. To her, it’s a scraped knee. To them, a city gate has just given way.',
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
