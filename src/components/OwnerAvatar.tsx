import { useState } from 'react';

interface OwnerAvatarProps {
  /** Legacy caller input is ignored so an unrelated archive portrait cannot replace Jerry's approved avatar. */
  src?: string;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const OFFICIAL_JERRY_AVATAR = '/assets/aistudio/jerry-owner-avatar_e0b81bc9.jpg';

const SIZE_CLASSES: Record<NonNullable<OwnerAvatarProps['size']>, string> = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-lg',
};

export function OwnerAvatar({ name, size = 'md', className = '' }: OwnerAvatarProps) {
  const [failed, setFailed] = useState(false);

  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  if (failed) {
    return (
      <div
        aria-label="Jerry official avatar unavailable"
        className={SIZE_CLASSES[size] + ' rounded-lg bg-slate-200 text-slate-700 font-semibold flex items-center justify-center shrink-0 border border-slate-300 ' + className}
      >
        {initials || 'JR'}
      </div>
    );
  }

  return (
    <img
      src={OFFICIAL_JERRY_AVATAR}
      alt="Jerry — official avatar"
      referrerPolicy="no-referrer"
      decoding="async"
      onError={() => setFailed(true)}
      className={SIZE_CLASSES[size] + ' rounded-lg object-cover shrink-0 border border-slate-200 bg-slate-100 ' + className}
    />
  );
}
