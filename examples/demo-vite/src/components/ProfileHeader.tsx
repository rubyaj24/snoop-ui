import type { User } from '../data';
import { Avatar } from './Avatar';
import { Badge } from './Badge';
import { Button } from './Button';
import { Card, Stat } from './Card';

export interface ProfileHeaderProps {
  user: User;
  posts: number;
}

export function ProfileHeader({ user, posts }: ProfileHeaderProps) {
  return (
    <Card>
      <div className="flex items-start gap-4">
        {/* INTENTIONAL: `name` is required on Avatar (prop/missing-required). */}
        {/* @ts-expect-error name is omitted on purpose */}
        <Avatar size="xl" />
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-gray-900">{user.name}</h1>
            {user.pro && <Badge variant="primary">Pro</Badge>}
          </div>
          <p className="text-sm text-gray-500">@{user.handle}</p>
          <p className="mt-2 text-gray-700">{user.bio}</p>
          <div className="mt-3 flex gap-6">
            <Stat label="Posts" value={posts} />
            <Stat label="Followers" value={user.followers.toLocaleString('en-US')} />
            <Stat label="Following" value={user.following.toLocaleString('en-US')} />
          </div>
        </div>
        <Button variant="secondary">Edit profile</Button>
      </div>
    </Card>
  );
}
