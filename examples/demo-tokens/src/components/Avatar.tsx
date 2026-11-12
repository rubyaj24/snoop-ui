export interface AvatarProps {
  name: string;
  size?: number;
}

/** Styled with an inline style object, so Snoop reports an inline source. */
export function Avatar({ name, size = 40 }: AvatarProps) {
  const initials = name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <span
      role="img"
      aria-label={name}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
        borderRadius: '50%',
        background: 'var(--color-accent)',
        color: '#fff',
        fontWeight: 600,
      }}
    >
      {initials}
    </span>
  );
}
