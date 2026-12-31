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
      <div className="row row-start">
        {/* INTENTIONAL: `name` is required on Avatar (prop/missing-required). */}
        {/* @ts-expect-error name is omitted on purpose */}
        <Avatar size="xl" />
        <div className="grow">
          <div className="row">
            <h1 className="heading">{user.name}</h1>
            {user.pro && <Badge variant="primary">Pro</Badge>}
          </div>
          <p className="muted">@{user.handle}</p>
          <p className="bio">{user.bio}</p>
          <div className="row stats">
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
