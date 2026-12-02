import React, { useEffect, useRef, useState } from 'react';
import {
  FileText,
  Star,
  MoreVertical,
  Edit3,
  Copy,
  FolderInput,
  Share2,
  Trash2,
  RotateCcw,
  ExternalLink,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { formatRelativeTime } from '../utils/formatters';
import { extractPlainTextPreview as previewFromDraft } from '../utils/draftUtils';

export function DocumentCard({
  doc,
  folderName = null,
  onOpen,
  onRename,
  onToggleFavorite,
  onDuplicate,
  onMoveToFolder,
  onShare,
  onTrash,
  onRestore,
  onPermanentDelete,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [draftTitle, setDraftTitle] = useState(doc.title);
  const menuRef = useRef(null);

  useEffect(() => {
    setDraftTitle(doc.title);
  }, [doc.title]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const handleOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const previewText = previewFromDraft(doc.content, 110);
  const isOwner = doc.userRole === 'OWNER';
  const canEdit = doc.userRole === 'OWNER' || doc.userRole === 'EDITOR';

  const commitRename = () => {
    setIsRenaming(false);
    const trimmed = draftTitle.trim();
    if (trimmed && trimmed !== doc.title) {
      onRename?.(doc, trimmed);
    } else {
      setDraftTitle(doc.title);
    }
  };

  const people = [
    { name: doc.ownerName, email: doc.ownerEmail, role: 'OWNER' },
    ...(doc.collaborators || []).slice(0, 3),
  ];

  return (
    <article
      className={`doc-card ${doc.isTrashed ? 'is-trashed' : ''}`}
      onClick={() => {
        if (!isRenaming && !doc.isTrashed) {
          onOpen?.(doc);
        }
      }}
    >
      <div className="doc-card-header">
        <div className="doc-card-icon">
          <FileText size={18} />
        </div>

        <div className="doc-card-badges">
          {folderName && <span className="doc-folder-chip">{folderName}</span>}
          {!isOwner && doc.userRole && (
            <span className={`role-pill role-${doc.userRole.toLowerCase()}`}>
              {doc.userRole}
            </span>
          )}
        </div>

        <div
          className="doc-card-actions"
          ref={menuRef}
          onClick={(e) => e.stopPropagation()}
        >
          {!doc.isTrashed && (
            <button
              type="button"
              className={`icon-btn icon-btn-sm star-btn ${doc.isFavorite ? 'is-starred' : ''}`}
              onClick={() => onToggleFavorite?.(doc)}
              title={doc.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
              aria-label={doc.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            >
              <Star size={15} fill={doc.isFavorite ? 'currentColor' : 'none'} />
            </button>
          )}

          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Document actions"
          >
            <MoreVertical size={15} />
          </button>

          {menuOpen && (
            <div className="dropdown-menu">
              {!doc.isTrashed ? (
                <>
                  <button
                    type="button"
                    className="dropdown-item"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpen?.(doc);
                    }}
                  >
                    <ExternalLink size={14} /> Open document
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setMenuOpen(false);
                        setIsRenaming(true);
                      }}
                    >
                      <Edit3 size={14} /> Rename
                    </button>
                  )}
                  <button
                    type="button"
                    className="dropdown-item"
                    onClick={() => {
                      setMenuOpen(false);
                      onToggleFavorite?.(doc);
                    }}
                  >
                    <Star size={14} />
                    {doc.isFavorite ? 'Unfavorite' : 'Add to Favorites'}
                  </button>
                  {isOwner && (
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setMenuOpen(false);
                        onMoveToFolder?.(doc);
                      }}
                    >
                      <FolderInput size={14} /> Move to Folder
                    </button>
                  )}
                  <button
                    type="button"
                    className="dropdown-item"
                    onClick={() => {
                      setMenuOpen(false);
                      onDuplicate?.(doc);
                    }}
                  >
                    <Copy size={14} /> Duplicate
                  </button>
                  {isOwner && (
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setMenuOpen(false);
                        onShare?.(doc);
                      }}
                    >
                      <Share2 size={14} /> Share &amp; Permissions
                    </button>
                  )}
                  {isOwner && (
                    <>
                      <div className="dropdown-divider" />
                      <button
                        type="button"
                        className="dropdown-item is-danger"
                        onClick={() => {
                          setMenuOpen(false);
                          onTrash?.(doc);
                        }}
                      >
                        <Trash2 size={14} /> Move to Trash
                      </button>
                    </>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="dropdown-item"
                    onClick={() => {
                      setMenuOpen(false);
                      onRestore?.(doc);
                    }}
                  >
                    <RotateCcw size={14} /> Restore document
                  </button>
                  <button
                    type="button"
                    className="dropdown-item is-danger"
                    onClick={() => {
                      setMenuOpen(false);
                      onPermanentDelete?.(doc);
                    }}
                  >
                    <Trash2 size={14} /> Delete permanently
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="doc-card-body">
        {isRenaming ? (
          <input
            type="text"
            className="doc-rename-input"
            value={draftTitle}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setDraftTitle(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename();
              if (e.key === 'Escape') {
                setDraftTitle(doc.title);
                setIsRenaming(false);
              }
            }}
            autoFocus
          />
        ) : (
          <h3 className="doc-card-title">{doc.title}</h3>
        )}
        <p className="doc-card-preview">
          {previewText || 'Empty document — click to start writing...'}
        </p>
      </div>

      <div className="doc-card-footer">
        <div className="doc-card-meta">
          <span className="doc-card-owner">{doc.ownerName || doc.ownerEmail}</span>
          <span className="doc-card-dot">·</span>
          <span className="doc-card-time">{formatRelativeTime(doc.updatedAt)}</span>
        </div>

        <div className="avatar-stack">
          {people.map((person, idx) => (
            <div key={person.email || idx} className="avatar-stack-item">
              <Avatar
                name={person.name}
                email={person.email}
                src={person.avatar}
                size={24}
              />
            </div>
          ))}
          {(doc.collaborators || []).length > 3 && (
            <span className="avatar-more">+{doc.collaborators.length - 3}</span>
          )}
        </div>
      </div>
    </article>
  );
}
