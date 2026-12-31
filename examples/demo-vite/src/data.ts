// Hardcoded demo data. The demo makes no network requests; images are local.

export interface User {
  handle: string;
  name: string;
  bio: string;
  followers: number;
  following: number;
  pro?: boolean;
}

export interface Post {
  id: string;
  author: string;
  time: string;
  text: string;
  image?: string;
  likes: number;
  comments: Comment[];
}

export interface Comment {
  id: string;
  author: string;
  text: string;
}

export const users: Record<string, User> = {
  maya: {
    handle: 'maya',
    name: 'Maya Chen',
    bio: 'Design systems at a tiny studio. Tokens or it did not happen.',
    followers: 1284,
    following: 312,
    pro: true,
  },
  leo: {
    handle: 'leo',
    name: 'Leo Martins',
    bio: 'Frontend, coffee, long walks through other people’s CSS.',
    followers: 532,
    following: 610,
  },
  ana: {
    handle: 'ana',
    name: 'Ana Ruiz',
    bio: 'Accessibility nerd. Contrast ratios are a love language.',
    followers: 2210,
    following: 98,
  },
};

export const currentUser = users.maya;

export const posts: Post[] = [
  {
    id: 'p1',
    author: 'leo',
    time: '2m',
    text: 'Shipped the new settings page. Every spacing value is a token now, and it only took three meetings.',
    likes: 24,
    comments: [
      { id: 'c1', author: 'maya', text: 'Three meetings is a record. Congrats!' },
      { id: 'c2', author: 'ana', text: 'Did the focus rings survive?' },
    ],
  },
  {
    id: 'p2',
    author: 'ana',
    time: '18m',
    text: 'Sunset from the office roof. Ran the contrast checker on it out of habit.',
    image: '/images/sunset.svg',
    likes: 87,
    comments: [{ id: 'c3', author: 'leo', text: 'The orange passes AA, I checked.' }],
  },
  {
    id: 'p3',
    author: 'maya',
    time: '1h',
    text: 'Photo from the meetup. (This image link is broken on purpose.)',
    image: '/images/meetup-missing.jpg',
    likes: 12,
    comments: [],
  },
  {
    id: 'p4',
    author: 'leo',
    time: '3h',
    text: 'Hot take: a component that renders the whole page is a page.',
    likes: 41,
    comments: [{ id: 'c4', author: 'maya', text: 'Snoop agrees, see extract candidates.' }],
  },
];
