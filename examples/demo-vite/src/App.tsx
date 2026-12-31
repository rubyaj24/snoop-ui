import { useState } from 'react';
import {
  Card,
  CommentList,
  Composer,
  Layout,
  PostCard,
  ProfileHeader,
  TrendsPanel,
  type Page,
} from './components';
import { currentUser, posts as initialPosts, users, type Post } from './data';

export default function App() {
  const [page, setPage] = useState<Page>('home');
  const [posts, setPosts] = useState<Post[]>(initialPosts);
  const [openPost, setOpenPost] = useState<string | null>(null);

  const addPost = (text: string) =>
    setPosts([
      { id: `new-${posts.length}`, author: currentUser.handle, time: 'now', text, likes: 0, comments: [] },
      ...posts,
    ]);

  const feed = page === 'home' ? posts : posts.filter((post) => post.author === currentUser.handle);
  const selected = posts.find((post) => post.id === openPost);

  return (
    <Layout page={page} onNavigate={setPage} aside={<TrendsPanel />}>
      {page === 'home' ? (
        <Composer name={currentUser.name} onPost={addPost} />
      ) : (
        <ProfileHeader user={currentUser} posts={feed.length} />
      )}
      {feed.map((post) => (
        <PostCard
          key={post.id}
          post={post}
          author={users[post.author]!}
          onOpen={(id) => setOpenPost(id === openPost ? null : id)}
        />
      ))}
      {selected && (
        <Card title="Replies">
          <CommentList comments={selected.comments} />
        </Card>
      )}
    </Layout>
  );
}
