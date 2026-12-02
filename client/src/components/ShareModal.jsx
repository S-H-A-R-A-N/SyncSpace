import React, { useState } from 'react';
import {
  X,
  UserPlus,
  Copy,
  Check,
  Globe,
  Lock,
  Trash2,
  Shield,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { collaborationApi } from '../services/apiClient';
import { useToast } from '../contexts/ToastContext';

export function ShareModal({ document, onClose, onUpdated }) {
  const toast = useToast();
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('EDITOR');
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!document) return null;

  const isOwner = document.userRole === 'OWNER';
  const shareUrl = `${window.location.origin}/doc/${document.id}`;

  const handleInvite = async (e) => {
    e.preventDefault();
    const email = inviteEmail.trim().toLowerCase();
    if (!email || !email.includes('@')) {
      toast.error('Please enter a valid collaborator email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await collaborationApi.shareDocument(document.id, {
        inviteEmail: email,
        role: inviteRole,
      });
      onUpdated?.(res.document);
      setInviteEmail('');
      toast.success(`Invited ${email} as ${inviteRole.toLowerCase()}.`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (email, role) => {
    setSubmitting(true);
    try {
      const res = await collaborationApi.shareDocument(document.id, {
        updateEmail: email,
        role,
      });
      onUpdated?.(res.document);
      toast.success(`Updated permissions for ${email}.`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveCollaborator = async (email) => {
    setSubmitting(true);
    try {
      const res = await collaborationApi.shareDocument(document.id, {
        removeEmail: email,
      });
      onUpdated?.(res.document);
      toast.info(`Removed ${email} from document.`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleLinkAccessChange = async (linkAccess) => {
    setSubmitting(true);
    try {
      const res = await collaborationApi.shareDocument(document.id, { linkAccess });
      onUpdated?.(res.document);
      toast.success('Link sharing settings updated.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast.success('Sharing link copied to clipboard.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not copy link automatically.');
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
    >
      <div className="modal-card modal-md" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-row">
            <Shield size={18} className="text-primary" />
            <h3 id="share-modal-title">Share &ldquo;{document.title}&rdquo;</h3>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close share dialog"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body share-modal-body">
          {isOwner ? (
            <form onSubmit={handleInvite} className="share-invite-form">
              <div className="share-invite-row">
                <input
                  type="email"
                  placeholder="Invite collaborator by email..."
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="input-control"
                  disabled={submitting}
                />
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  className="select-control"
                  disabled={submitting}
                  aria-label="Collaborator role"
                >
                  <option value="EDITOR">Can edit</option>
                  <option value="VIEWER">Can view</option>
                </select>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submitting}
                >
                  <UserPlus size={15} />
                  Invite
                </button>
              </div>
            </form>
          ) : (
            <div className="alert alert-info">
              <span>Only the document owner can invite collaborators or change access rules.</span>
            </div>
          )}

          <div className="share-section">
            <div className="share-section-title">People with access</div>
            <div className="share-people-list">
              <div className="share-person-row">
                <div className="share-person-info">
                  <Avatar
                    name={document.ownerName}
                    email={document.ownerEmail}
                    size={32}
                  />
                  <div>
                    <div className="share-person-name">
                      {document.ownerName || document.ownerEmail}
                    </div>
                    <div className="share-person-email">{document.ownerEmail}</div>
                  </div>
                </div>
                <span className="role-pill role-owner">Owner</span>
              </div>

              {(document.collaborators || []).map((collab) => (
                <div key={collab.email} className="share-person-row">
                  <div className="share-person-info">
                    <Avatar
                      name={collab.name}
                      email={collab.email}
                      src={collab.avatar}
                      size={32}
                    />
                    <div>
                      <div className="share-person-name">
                        {collab.name || collab.email.split('@')[0]}
                      </div>
                      <div className="share-person-email">{collab.email}</div>
                    </div>
                  </div>
                  <div className="share-person-actions">
                    {isOwner ? (
                      <>
                        <select
                          value={collab.role}
                          onChange={(e) => handleRoleChange(collab.email, e.target.value)}
                          className="select-control select-sm"
                          disabled={submitting}
                          aria-label={`Role for ${collab.email}`}
                        >
                          <option value="EDITOR">Editor</option>
                          <option value="VIEWER">Viewer</option>
                        </select>
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm text-danger"
                          onClick={() => handleRemoveCollaborator(collab.email)}
                          disabled={submitting}
                          title="Remove collaborator"
                          aria-label={`Remove ${collab.email}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </>
                    ) : (
                      <span className={`role-pill role-${collab.role?.toLowerCase()}`}>
                        {collab.role}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="share-section">
            <div className="share-section-title">General access</div>
            <div className="share-link-access-row">
              <div className="share-access-icon">
                {document.linkAccess === 'restricted' ? (
                  <Lock size={18} />
                ) : (
                  <Globe size={18} className="text-primary" />
                )}
              </div>
              <div className="share-access-meta">
                <select
                  value={document.linkAccess || 'restricted'}
                  onChange={(e) => handleLinkAccessChange(e.target.value)}
                  disabled={!isOwner || submitting}
                  className="select-control"
                  aria-label="General link access"
                >
                  <option value="restricted">Restricted (only invited people)</option>
                  <option value="anyone_view">Anyone with link can view</option>
                  <option value="anyone_edit">Anyone with link can edit</option>
                </select>
                <p className="share-access-hint">
                  {document.linkAccess === 'anyone_edit'
                    ? 'Any signed-in user with this link can view and edit.'
                    : document.linkAccess === 'anyone_view'
                    ? 'Any signed-in user with this link can view in read-only mode.'
                    : 'Only listed collaborators and the owner can open this document.'}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="modal-footer modal-footer-between">
          <button type="button" className="btn btn-secondary" onClick={handleCopyLink}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? 'Link Copied' : 'Copy Link'}
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
