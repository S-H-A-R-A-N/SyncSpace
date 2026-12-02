import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  UserPlus,
  Users,
  FileText,
  Trash2,
  Edit3,
  Check,
  ExternalLink,
} from 'lucide-react';
import { Sidebar } from '../components/Sidebar';
import { Avatar } from '../components/Avatar';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { documentApi } from '../services/apiClient';
import {
  inviteWorkspaceMember,
  listFolders,
  listUserWorkspaces,
  removeWorkspaceMember,
  updateWorkspaceMemberRole,
  updateWorkspaceName,
} from '../services/firestoreService';
import { formatRelativeTime } from '../utils/formatters';

export function TeamPage() {
  const { currentUser } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [folders, setFolders] = useState([]);
  const [workspaces, setWorkspaces] = useState([]);
  const [activeWsId, setActiveWsId] = useState('');
  const [sharedDocs, setSharedDocs] = useState([]);
  const [loading, setLoading] = useState(true);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('EDITOR');
  const [editingName, setEditingName] = useState(false);
  const [wsNameDraft, setWsNameDraft] = useState('');

  const loadTeamData = useCallback(async () => {
    if (!currentUser) return;
    setLoading(true);
    try {
      const [wsList, folderList, docRes] = await Promise.all([
        listUserWorkspaces(currentUser),
        listFolders(currentUser.uid).catch(() => []),
        documentApi.list({ trashed: 'false' }).catch(() => ({ documents: [] })),
      ]);
      setWorkspaces(wsList);
      const selected = wsList[0];
      if (selected) {
        setActiveWsId((prev) => prev || selected.id);
        setWsNameDraft(selected.name);
      }
      setFolders(folderList);
      setSharedDocs(
        (docRes.documents || []).filter(
          (d) => (d.collaborators || []).length > 0 || d.ownerId !== currentUser.uid
        )
      );
    } catch (err) {
      toast.error(err.message || 'Failed to load team workspace.');
    } finally {
      setLoading(false);
    }
  }, [currentUser, toast]);

  useEffect(() => {
    loadTeamData();
  }, [loadTeamData]);

  const activeWorkspace = workspaces.find((w) => w.id === activeWsId) || workspaces[0];
  const isOwner = activeWorkspace?.ownerId === currentUser?.uid;

  const handleSaveWorkspaceName = async () => {
    if (!activeWorkspace || !wsNameDraft.trim()) return;
    try {
      await updateWorkspaceName(activeWorkspace.id, wsNameDraft);
      setWorkspaces((prev) =>
        prev.map((w) =>
          w.id === activeWorkspace.id ? { ...w, name: wsNameDraft.trim() } : w
        )
      );
      setEditingName(false);
      toast.success('Workspace name updated.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleInviteMember = async (e) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    if (!inviteEmail.trim() || !inviteEmail.includes('@')) {
      toast.error('Please enter a valid teammate email address.');
      return;
    }
    try {
      await inviteWorkspaceMember(activeWorkspace.id, {
        email: inviteEmail,
        role: inviteRole,
      });
      setInviteEmail('');
      toast.success(`Added ${inviteEmail.trim()} to team workspace.`);
      await loadTeamData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRoleChange = async (email, role) => {
    if (!activeWorkspace) return;
    try {
      await updateWorkspaceMemberRole(activeWorkspace.id, email, role);
      toast.success(`Updated role for ${email}.`);
      await loadTeamData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRemoveMember = async (email) => {
    if (!activeWorkspace) return;
    const ok = await confirm({
      title: 'Remove team member?',
      message: `${email} will be removed from "${activeWorkspace.name}".`,
      confirmLabel: 'Remove Member',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      await removeWorkspaceMember(activeWorkspace.id, email);
      toast.info(`Removed ${email} from workspace.`);
      await loadTeamData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateDoc = async () => {
    try {
      const res = await documentApi.create({
        title: 'Team Document',
        workspaceId: activeWorkspace?.id,
      });
      navigate(`/doc/${res.document.id}`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="workspace-shell">
      <Sidebar
        folders={folders}
        onCreateDocument={handleCreateDoc}
        isOpenMobile={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <main className="workspace-main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-only-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={20} />
            </button>
            <div className="topbar-breadcrumb">
              <Users size={18} className="text-primary" />
              <span>Team Workspace</span>
            </div>
          </div>

          {workspaces.length > 1 && (
            <div className="topbar-right">
              <select
                className="select-control"
                value={activeWsId}
                onChange={(e) => {
                  setActiveWsId(e.target.value);
                  const found = workspaces.find((w) => w.id === e.target.value);
                  if (found) setWsNameDraft(found.name);
                }}
              >
                {workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </header>

        <div className="workspace-content">
          {loading ? (
            <div className="panel-card">
              <p className="muted-text">Loading team workspace...</p>
            </div>
          ) : activeWorkspace ? (
            <div className="team-layout">
              <section className="panel-card">
                <div className="panel-header-row">
                  <div>
                    {editingName ? (
                      <div className="inline-edit-row">
                        <input
                          type="text"
                          className="input-control"
                          value={wsNameDraft}
                          onChange={(e) => setWsNameDraft(e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={handleSaveWorkspaceName}
                        >
                          <Check size={15} /> Save
                        </button>
                      </div>
                    ) : (
                      <div className="title-with-edit">
                        <h1 className="page-title">{activeWorkspace.name}</h1>
                        {isOwner && (
                          <button
                            type="button"
                            className="icon-btn icon-btn-sm"
                            onClick={() => setEditingName(true)}
                            aria-label="Rename workspace"
                          >
                            <Edit3 size={15} />
                          </button>
                        )}
                      </div>
                    )}
                    <p className="page-subtitle">
                      {(activeWorkspace.members || []).length} team member
                      {(activeWorkspace.members || []).length === 1 ? '' : 's'}
                    </p>
                  </div>
                </div>

                {isOwner && (
                  <form onSubmit={handleInviteMember} className="team-invite-bar">
                    <input
                      type="email"
                      className="input-control"
                      placeholder="Invite teammate by email..."
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                    />
                    <select
                      className="select-control"
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value)}
                    >
                      <option value="EDITOR">Editor</option>
                      <option value="VIEWER">Viewer</option>
                    </select>
                    <button type="submit" className="btn btn-primary">
                      <UserPlus size={16} /> Invite Member
                    </button>
                  </form>
                )}

                <div className="member-list">
                  {(activeWorkspace.members || []).map((member) => (
                    <div key={member.email} className="member-row">
                      <div className="member-info">
                        <Avatar
                          name={member.name}
                          email={member.email}
                          src={member.avatar}
                          size={38}
                          online={Boolean(member.online)}
                        />
                        <div>
                          <div className="member-name">
                            {member.name || member.email.split('@')[0]}
                            {member.email === currentUser?.email?.toLowerCase() && (
                              <span className="you-tag">You</span>
                            )}
                          </div>
                          <div className="member-sub">
                            {member.email} ·{' '}
                            <span className={member.online ? 'text-success' : 'muted-text'}>
                              {member.online ? 'Online' : 'Offline'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="member-actions">
                        {member.role === 'OWNER' ? (
                          <span className="role-pill role-owner">OWNER</span>
                        ) : isOwner ? (
                          <>
                            <select
                              className="select-control select-sm"
                              value={member.role}
                              onChange={(e) =>
                                handleRoleChange(member.email, e.target.value)
                              }
                            >
                              <option value="EDITOR">EDITOR</option>
                              <option value="VIEWER">VIEWER</option>
                            </select>
                            <button
                              type="button"
                              className="icon-btn icon-btn-sm text-danger"
                              onClick={() => handleRemoveMember(member.email)}
                              aria-label={`Remove ${member.email}`}
                            >
                              <Trash2 size={15} />
                            </button>
                          </>
                        ) : (
                          <span
                            className={`role-pill role-${member.role?.toLowerCase()}`}
                          >
                            {member.role}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="panel-card">
                <div className="panel-header-row">
                  <div>
                    <h2 className="section-title">Shared Workspace Documents</h2>
                    <p className="page-subtitle">
                      Documents actively shared across collaborators
                    </p>
                  </div>
                </div>

                {sharedDocs.length === 0 ? (
                  <div className="empty-inline">
                    <FileText size={20} />
                    <span>
                      No shared documents yet. Open any document and click &ldquo;Share&rdquo;
                      to collaborate with teammates.
                    </span>
                  </div>
                ) : (
                  <div className="shared-docs-table">
                    {sharedDocs.map((doc) => (
                      <div
                        key={doc.id}
                        className="shared-doc-row"
                        onClick={() => navigate(`/doc/${doc.id}`)}
                      >
                        <div className="shared-doc-main">
                          <FileText size={16} className="text-primary" />
                          <div>
                            <div className="shared-doc-title">{doc.title}</div>
                            <div className="shared-doc-meta">
                              Owner: {doc.ownerName || doc.ownerEmail} · Updated{' '}
                              {formatRelativeTime(doc.updatedAt)}
                            </div>
                          </div>
                        </div>
                        <div className="shared-doc-right">
                          <span className="collaborator-count">
                            {(doc.collaborators || []).length + 1} members
                          </span>
                          <span className={`role-pill role-${doc.userRole?.toLowerCase()}`}>
                            {doc.userRole}
                          </span>
                          <ExternalLink size={15} className="muted-text" />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}
