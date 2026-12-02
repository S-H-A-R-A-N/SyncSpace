import React from 'react';

export function BrandLogo({ size = 28, showTagline = false }) {
  return (
    <div className="brand-logo">
      <div
        className="brand-mark"
        style={{ width: size, height: size }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 32 32" width={size} height={size}>
          <rect width="32" height="32" rx="8" fill="#635BFF" />
          <path
            d="M9 11.5C9 10.1 10.1 9 11.5 9h9c1.4 0 2.5 1.1 2.5 2.5v1.5h-4v-1h-6v3h7.5c1.4 0 2.5 1.1 2.5 2.5v3c0 1.4-1.1 2.5-2.5 2.5h-9C10.1 23 9 21.9 9 20.5V19h4v1h6v-3h-7.5C10.1 17 9 15.9 9 14.5v-3z"
            fill="#FFFFFF"
          />
        </svg>
      </div>
      <div className="brand-text-wrap">
        <span className="brand-name">SyncSpace</span>
        {showTagline && <span className="brand-tagline">Your Ideas, Together.</span>}
      </div>
    </div>
  );
}
