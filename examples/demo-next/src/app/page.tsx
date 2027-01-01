import { Composer } from '@/components/Composer';
import { Layout } from '@/components/Layout';
import { PostCard } from '@/components/PostCard';
import { TrendsPanel } from '@/components/TrendsPanel';
import { AppProviders } from '@/context';
import { currentUser, posts, users } from '@/data';

export default function Home() {
  return (
    <Layout
      page="home"
      me={currentUser.handle}
      aside={
        <AppProviders>
          <TrendsPanel />
        </AppProviders>
      }
    >
      <Composer name={currentUser.name} />
      {posts.map((post) => (
        <PostCard key={post.id} post={post} author={users[post.author]!} />
      ))}
    </Layout>
  );
}
