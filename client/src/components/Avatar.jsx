import React from 'react';
import { getAvatarColor, getInitials } from '../utils/formatters';

export function Avatar({
  name = '',
  email = '',
  src = '',
  size = 32,
  online = undefined,
  title = undefined,
}) {
  const label = name || email || 'User';
  const initials = getInitials(label);
  const bg = getAvatarColor(email || name || 'syncspace');

  return (
    <div
      className="avatar-wrap"
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.38)) }}
      title={title || label}
    >
      {src ? (
        <img src={src} alt={label} className="avatar-img" referrerPolicy="no-referrer" />
      ) : (
        <span className="avatar-fallback" style={{ backgroundColor: bg }}>
          {initials}
        </span>
      )}
      {online !== undefined && (
        <span
          className={`avatar-status-dot ${online ? 'is-online' : 'is-offline'}`}
          aria-label={online ? 'Online' : 'Offline'}
        />
      )}
    </div>
  );
}
