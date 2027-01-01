import { notFound } from 'next/navigation';
import { Layout } from '@/components/Layout';
import { PostCard } from '@/components/PostCard';
import { ProfileHeader } from '@/components/ProfileHeader';
import { TrendsPanel } from '@/components/TrendsPanel';
import { AppProviders } from '@/context';
import { currentUser, posts, users } from '@/data';

export function generateStaticParams() {
  return Object.keys(users).map((handle) => ({ handle }));
}

export default async function ProfilePage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const user = users[handle];
  if (!user) notFound();
  const feed = posts.filter((post) => post.author === handle);

  return (
    <Layout
      page={handle === currentUser.handle ? 'profile' : 'home'}
      me={currentUser.handle}
      aside={
        <AppProviders>
          <TrendsPanel />
        </AppProviders>
      }
    >
      <ProfileHeader user={user} posts={feed.length} />
      {feed.map((post) => (
        <PostCard key={post.id} post={post} author={user} />
      ))}
    </Layout>
  );
}
