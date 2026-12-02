import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  Settings,
  Save,
  KeyRound,
  LogOut,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { Sidebar } from '../components/Sidebar';
import { Avatar } from '../components/Avatar';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { collaborationApi, documentApi } from '../services/apiClient';
import { listFolders } from '../services/firestoreService';

export function SettingsPage() {
  const { currentUser, userProfile, updateUserProfile, resetPassword, logout } =
    useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [folders, setFolders] = useState([]);
  const [displayName, setDisplayName] = useState(
    userProfile?.displayName || currentUser?.displayName || ''
  );
  const [photoURL, setPhotoURL] = useState(
    userProfile?.photoURL || currentUser?.photoURL || ''
  );
  const [saving, setSaving] = useState(false);
  const [health, setHealth] = useState(null);

  useEffect(() => {
    setDisplayName(userProfile?.displayName || currentUser?.displayName || '');
    setPhotoURL(userProfile?.photoURL || currentUser?.photoURL || '');
  }, [userProfile, currentUser]);

  useEffect(() => {
    if (currentUser) {
      listFolders(currentUser.uid).then(setFolders).catch(() => {});
    }
    collaborationApi.health().then(setHealth).catch(() => setHealth({ status: 'offline' }));
  }, [currentUser]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!displayName.trim()) {
      toast.error('Display name cannot be empty.');
      return;
    }
    setSaving(true);
    try {
      await updateUserProfile({
        displayName: displayName.trim(),
        photoURL: photoURL.trim(),
      });
      toast.success('Profile updated.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!currentUser?.email) return;
    try {
      await resetPassword(currentUser.email);
      toast.success(`Password reset email sent to ${currentUser.email}.`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateDoc = async () => {
    try {
      const res = await documentApi.create({ title: 'Untitled Document' });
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
              <Settings size={18} className="text-primary" />
              <span>Account &amp; Workspace Settings</span>
            </div>
          </div>
        </header>

        <div className="workspace-content settings-layout">
          <section className="panel-card">
            <h1 className="page-title" style={{ marginBottom: 6 }}>
              Profile Settings
            </h1>
            <p className="page-subtitle" style={{ marginBottom: 20 }}>
              Manage how collaborators see you in documents and presence indicators.
            </p>

            <div className="settings-avatar-preview">
              <Avatar
                name={displayName}
                email={currentUser?.email}
                src={photoURL}
                size={56}
                online
              />
              <div>
                <div className="member-name">{displayName || 'User'}</div>
                <div className="member-sub">{currentUser?.email}</div>
              </div>
            </div>

            <form onSubmit={handleSaveProfile} className="settings-form">
              <div className="form-field">
                <label htmlFor="settings-name">Full name</label>
                <input
                  id="settings-name"
                  type="text"
                  className="input-control"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>

              <div className="form-field">
                <label htmlFor="settings-photo">Avatar URL (optional)</label>
                <input
                  id="settings-photo"
                  type="url"
                  className="input-control"
                  placeholder="https://example.com/avatar.jpg"
                  value={photoURL}
                  onChange={(e) => setPhotoURL(e.target.value)}
                />
              </div>

              <div className="form-field">
                <label>Email address</label>
                <input
                  type="email"
                  className="input-control"
                  value={currentUser?.email || ''}
                  disabled
                />
              </div>

              <div className="settings-actions">
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  <Save size={15} /> {saving ? 'Saving...' : 'Save Profile'}
                </button>
              </div>
            </form>
          </section>

          <section className="panel-card">
            <h2 className="section-title" style={{ marginBottom: 12 }}>
              Security &amp; Session
            </h2>
            <div className="settings-row">
              <div>
                <div className="member-name">Password Reset</div>
                <div className="member-sub">
                  Send a secure Firebase password reset email to {currentUser?.email}.
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handlePasswordReset}
              >
                <KeyRound size={14} /> Send Reset Email
              </button>
            </div>

            <div className="settings-row">
              <div>
                <div className="member-name">Sign Out</div>
                <div className="member-sub">
                  End your active session on this browser.
                </div>
              </div>
              <button
                type="button"
                className="btn btn-danger-outline btn-sm"
                onClick={async () => {
                  await logout();
                  navigate('/login');
                }}
              >
                <LogOut size={14} /> Sign Out
              </button>
            </div>
          </section>

          <section className="panel-card">
            <h2 className="section-title" style={{ marginBottom: 12 }}>
              Real-Time Server Diagnostics
            </h2>
            <div className="health-grid">
              <div className="health-item">
                {health?.status === 'ok' ? (
                  <CheckCircle2 size={16} className="text-success" />
                ) : (
                  <AlertCircle size={16} className="text-danger" />
                )}
                <span>
                  Backend API:{' '}
                  <strong>{health?.status === 'ok' ? 'Connected' : 'Offline'}</strong>
                </span>
              </div>
              <div className="health-item">
                {health?.firebaseConfigured ? (
                  <CheckCircle2 size={16} className="text-success" />
                ) : (
                  <AlertCircle size={16} className="text-warning" />
                )}
                <span>
                  Firebase Admin:{' '}
                  <strong>
                    {health?.firebaseConfigured ? 'Configured' : 'Needs server/.env'}
                  </strong>
                </span>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
