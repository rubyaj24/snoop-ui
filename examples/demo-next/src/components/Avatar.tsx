export interface AvatarProps {
  /** Display name, used for initials and the accessible label. */
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

function initials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function Avatar({ name, size = 'md' }: AvatarProps) {
  // `name` may be undefined at runtime (see ProfileHeader), so fall back safely.
  const label = name ?? '';
  return (
    <span
      role="img"
      aria-label={label || undefined}
      className={`avatar avatar-${size} avatar-tone-${label.length % 4}`}
    >
      {initials(label)}
    </span>
  );
}
