import React from 'react';
import { Users, Wifi, WifiOff, RefreshCw, Share2, X } from 'lucide-react';
import { Avatar } from './Avatar';
import { formatRelativeTime } from '../utils/formatters';

export function CollaboratorsPanel({
  document,
  participants = [],
  typingUsers = {},
  connectionStatus = 'connecting',
  currentUserId,
  onOpenShare,
  onClose,
}) {
  const activeByEmail = new Map();
  participants.forEach((p) => {
    if (p.email) activeByEmail.set(p.email.toLowerCase(), p);
  });

  const allInvited = [
    {
      uid: document.ownerId,
      email: document.ownerEmail,
      name: document.ownerName,
      role: 'OWNER',
    },
    ...(document.collaborators || []),
  ];

  // Also include link-access participants not in explicit collaborators list
  participants.forEach((p) => {
    const emailKey = (p.email || '').toLowerCase();
    if (!allInvited.some((inv) => (inv.email || '').toLowerCase() === emailKey)) {
      allInvited.push(p);
    }
  });

  return (
    <aside className="collab-panel" aria-label="Collaborators and live presence">
      <div className="collab-panel-header">
        <div className="collab-panel-title">
          <Users size={16} />
          <span>Collaborators</span>
          <span className="collab-count-badge">{participants.length} online</span>
        </div>
        {onClose && (
          <button
            type="button"
            className="icon-btn icon-btn-sm mobile-only-btn"
            onClick={onClose}
            aria-label="Close collaborators panel"
          >
            <X size={16} />
          </button>
        )}
      </div>

      <div className="collab-connection-card">
        {connectionStatus === 'connected' ? (
          <>
            <Wifi size={15} className="text-success" />
            <span>Real-time sync connected</span>
          </>
        ) : connectionStatus === 'reconnecting' || connectionStatus === 'connecting' ? (
          <>
            <RefreshCw size={15} className="spin text-amber" />
            <span>
              {connectionStatus === 'connecting'
                ? 'Connecting to room...'
                : 'Reconnecting...'}
            </span>
          </>
        ) : (
          <>
            <WifiOff size={15} className="text-danger" />
            <span>Offline — changes kept locally</span>
          </>
        )}
      </div>

      <div className="collab-section">
        <div className="collab-section-label">Active in Document</div>
        {participants.length === 0 ? (
          <p className="collab-empty">No active sessions connected.</p>
        ) : (
          <ul className="collab-list">
            {participants.map((p) => {
              const isTyping = Boolean(typingUsers[p.uid]);
              const isSelf = p.uid === currentUserId;
              return (
                <li key={p.socketId || p.uid} className="collab-person-item">
                  <Avatar
                    name={p.name}
                    email={p.email}
                    src={p.avatar}
                    size={30}
                    online={p.status !== 'idle'}
                  />
                  <div className="collab-person-meta">
                    <div className="collab-person-name">
                      {p.name || p.email}
                      {isSelf && <span className="you-tag">You</span>}
                    </div>
                    <div className="collab-person-sub">
                      {isTyping ? (
                        <span className="typing-indicator-text">Editing now...</span>
                      ) : (
                        <span>Active {formatRelativeTime(p.lastActive)}</span>
                      )}
                    </div>
                  </div>
                  <span className={`role-pill role-${p.role?.toLowerCase()}`}>
                    {p.role}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="collab-section">
        <div className="collab-section-label">Document Access</div>
        <ul className="collab-list">
          {allInvited.map((person) => {
            const onlineEntry = activeByEmail.get((person.email || '').toLowerCase());
            return (
              <li key={person.email || person.uid} className="collab-person-item">
                <Avatar
                  name={person.name}
                  email={person.email}
                  src={person.avatar}
                  size={28}
                  online={Boolean(onlineEntry)}
                />
                <div className="collab-person-meta">
                  <div className="collab-person-name">
                    {person.name || person.email?.split('@')[0]}
                  </div>
                  <div className="collab-person-sub">
                    {onlineEntry ? 'Online in editor' : 'Offline'}
                  </div>
                </div>
                <span className={`role-pill role-${person.role?.toLowerCase()}`}>
                  {person.role}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      {document.userRole === 'OWNER' && (
        <div className="collab-panel-footer">
          <button
            type="button"
            className="btn btn-secondary btn-full btn-sm"
            onClick={onOpenShare}
          >
            <Share2 size={14} /> Manage Sharing &amp; Roles
          </button>
        </div>
      )}
    </aside>
  );
}
