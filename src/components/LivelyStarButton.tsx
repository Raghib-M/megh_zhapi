import React, { useState } from 'react';
import { Star } from 'lucide-react';

interface LivelyStarButtonProps {
  starred: boolean;
  label: string;
  onToggle: () => void | Promise<void>;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * Tactile star button that pops with an elastic spring bounce
 * and emits a tiny golden sparkle ring when activated.
 */
export const LivelyStarButton: React.FC<LivelyStarButtonProps> = ({
  starred,
  label,
  onToggle,
  size = 'md',
  className = '',
}) => {
  const [burstKey, setBurstKey] = useState(0);

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setBurstKey((k) => k + 1);
    void onToggle();
  };

  const iconClass = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';

  const hasPosition = /\b(absolute|fixed|sticky|relative)\b/.test(className);

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={label}
      className={`${hasPosition ? '' : 'relative '}inline-flex items-center justify-center cursor-pointer transition-transform active:scale-90 ${className}`}
    >
      {burstKey > 0 && starred && (
        <svg
          key={`burst-${burstKey}`}
          viewBox="0 0 36 36"
          aria-hidden="true"
          className="pointer-events-none absolute w-8 h-8 mj-star-burst"
        >
          {[0, 60, 120, 180, 240, 300].map((deg) => (
            <line
              key={deg}
              x1="18"
              y1="6"
              x2="18"
              y2="2"
              stroke="var(--mj-accent)"
              strokeWidth="2"
              strokeLinecap="round"
              transform={`rotate(${deg} 18 18)`}
            />
          ))}
        </svg>
      )}
      <Star
        key={`star-${burstKey}`}
        className={`${iconClass} transition-colors ${burstKey > 0 ? 'mj-star-pop' : ''} ${
          starred ? 'fill-[var(--mj-accent)] text-[var(--mj-accent)]' : 'text-[var(--mj-text-muted)]'
        }`}
      />
    </button>
  );
};
