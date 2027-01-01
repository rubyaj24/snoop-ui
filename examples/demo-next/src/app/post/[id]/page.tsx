import { notFound } from 'next/navigation';
import { Card } from '@/components/Card';
import { CommentList } from '@/components/CommentList';
import { Layout } from '@/components/Layout';
import { PostCard } from '@/components/PostCard';
import { TrendsPanel } from '@/components/TrendsPanel';
import { AppProviders } from '@/context';
import { currentUser, posts, users } from '@/data';

export function generateStaticParams() {
  return posts.map((post) => ({ id: post.id }));
}

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const post = posts.find((candidate) => candidate.id === id);
  if (!post) notFound();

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
      <PostCard post={post} author={users[post.author]!} />
      <Card title="Replies">
        <CommentList comments={post.comments} />
      </Card>
    </Layout>
  );
}
