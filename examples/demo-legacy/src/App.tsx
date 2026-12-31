import { useState } from 'react';
import { Composer } from './components/Composer';
import { Layout } from './components/Layout';
import { PostCard } from './components/PostCard';

const initialPosts = [
  { author: 'Ada Lovelace', body: 'Notes on the analytical engine.', likes: 3 },
  { author: 'Grace Hopper', body: 'Found the first bug today.', likes: 5 },
];

export default function App() {
  const [posts, setPosts] = useState(initialPosts);
  return (
    <Layout>
      <h1 className="text-2xl font-semibold text-ink">Snoop Social</h1>
      <Composer onPost={(body) => setPosts([{ author: 'You', body, likes: 0 }, ...posts])} />
      {posts.map((post) => (
        <PostCard key={`${post.author}-${post.body}`} {...post} />
      ))}
    </Layout>
  );
}
