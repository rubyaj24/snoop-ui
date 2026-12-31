interface AvatarProps {
  /** Display name, used for initials and the accessible label. */
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const sizes: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-20 h-20 text-2xl',
};

const colors = ['bg-primary-500', 'bg-success-500', 'bg-warning-500', 'bg-error-500'];

function initials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function Avatar({ name = '', size = 'md' }: AvatarProps) {
  const color = colors[name.length % colors.length];
  return (
    <span
      role="img"
      aria-label={name}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ${sizes[size]} ${color}`}
    >
      {initials(name)}
    </span>
  );
}
