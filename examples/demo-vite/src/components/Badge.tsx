import React from 'react';

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'primary' | 'success' | 'warning' | 'error' | 'outline';
  size?: 'sm' | 'md' | 'lg';
  dot?: boolean;
  dotColor?: string;
}

const variantClasses: Record<BadgeProps['variant'], string> = {
  default: 'bg-gray-100 text-gray-700',
  primary: 'bg-primary-100 text-primary-700',
  success: 'bg-success-100 text-success-700',
  warning: 'bg-warning-100 text-warning-700',
  error: 'bg-error-100 text-error-700',
  outline: 'bg-transparent border border-gray-300 text-gray-700',
};

const sizeClasses: Record<BadgeProps['size'], string> = {
  sm: 'px-2 py-0.5 text-xs',
  md: 'px-2.5 py-0.5 text-sm',
  lg: 'px-3 py-1 text-base',
};

export function Badge({
  variant = 'default',
  size = 'md',
  dot,
  dotColor,
  className = '',
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={`
        inline-flex items-center gap-1.5 font-medium rounded-full
        ${variantClasses[variant]} ${sizeClasses[size]} ${className}
      `}
      {...props}
    >
      {dot && (
        <span
          className="w-1.5 h-1.5 rounded-full flex-shrink-0"
          style={{ backgroundColor: dotColor || 'currentColor' }}
        />
      )}
      {children}
    </span>
  );
}

export interface AvatarProps {
  src?: string;
  alt?: string;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  shape?: 'circle' | 'square';
  status?: 'online' | 'away' | 'busy' | 'offline';
  className?: string;
}

const avatarSizeClasses: Record<AvatarProps['size'], string> = {
  xs: 'w-6 h-6 text-xs',
  sm: 'w-8 h-8 text-sm',
  md: 'w-10 h-10 text-base',
  lg: 'w-12 h-12 text-lg',
  xl: 'w-16 h-16 text-xl',
};

const statusSize: Record<AvatarProps['size'], string> = {
  xs: 'w-1.5 h-1.5',
  sm: 'w-2 h-2',
  md: 'w-2.5 h-2.5',
  lg: 'w-3 h-3',
  xl: 'w-4 h-4',
};

const statusColors: Record<AvatarProps['status'], string> = {
  online: '#22c55e',
  away: '#f59e0b',
  busy: '#ef4444',
  offline: '#9ca3af',
};

function getInitials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

function getColorFromName(name: string): string {
  const colors = [
    'bg-primary-500',
    'bg-success-500',
    'bg-warning-500',
    'bg-error-500',
    'bg-purple-500',
    'bg-pink-500',
    'bg-indigo-500',
    'bg-teal-500',
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colors[Math.abs(hash) % colors.length];
}

export function Avatar({ src, alt, name, size = 'md', shape = 'circle', status, className = '' }: AvatarProps) {
  const shapeClass = shape === 'circle' ? 'rounded-full' : 'rounded-xl';
  const statusColor = status ? statusColors[status] : undefined;

  if (src) {
    return (
      <span className={`inline-block relative ${className}`}>
        <img
          src={src}
          alt={alt || name || 'Avatar'}
          className={`object-cover ${avatarSizeClasses[size]} ${shapeClass}`}
        />
        {status && (
          <span
            className={`absolute bottom-0 right-0 border-2 border-white ${statusSize[size]} rounded-full`}
            style={{ backgroundColor: statusColor }}
            aria-label={status}
          />
        )}
      </span>
    );
  }

  const bgClass = getColorFromName(name || 'User');
  const initials = name ? getInitials(name) : '?';

  return (
    <span className={`inline-flex items-center justify-center font-medium text-white ${avatarSizeClasses[size]} ${shapeClass} ${bgClass} ${className}`}>
      {initials}
      {status && (
        <span
          className={`absolute bottom-0 right-0 border-2 border-white ${statusSize[size]} rounded-full`}
          style={{ backgroundColor: statusColor }}
          aria-label={status}
        />
      )}
    </span>
  );
}