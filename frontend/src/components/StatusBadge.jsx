import React from 'react';
import { getSeverityStyle } from '../utils/formatters';

export default function StatusBadge({ status = 'Normal', pulse = false, size = 'sm' }) {
  const style = getSeverityStyle(status);
  const sizeClass = size === 'md' ? 'px-3 py-1 text-xs' : 'px-2.5 py-0.5 text-[11px]';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-medium tracking-wide ${sizeClass} ${style.badge}`}
    >
      <span className="relative flex h-2 w-2">
        {pulse && status !== 'Normal' && (
          <span
            className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${style.dot}`}
          />
        )}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${style.dot}`} />
      </span>
      {status}
    </span>
  );
}
