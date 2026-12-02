import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Home,
  FileText,
  Users,
  Star,
  Clock,
  Trash2,
  UserPlus,
  Activity,
  Settings,
  Plus,
  Folder,
  FolderPlus,
  LogOut,
  X,
  MoreHorizontal,
  Edit2,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { Avatar } from './Avatar';
import { useAuth } from '../contexts/AuthContext';

export function Sidebar({
  folders = [],
  activeFolderId = null,
  onSelectFolder,
  onCreateDocument,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  isOpenMobile = false,
  onCloseMobile,
  documentCounts = {},
}) {
  const { currentUser, userProfile, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [folderMenuId, setFolderMenuId] = useState(null);

  const searchParams = new URLSearchParams(location.search);
  const currentView = searchParams.get('view') || 'home';
  const isDashboard = location.pathname === '/dashboard';

  const navItems = [
    { id: 'home', label: 'Home', icon: Home, path: '/dashboard' },
    { id: 'mine', label: 'My Documents', icon: FileText, path: '/dashboard?view=mine' },
    { id: 'shared', label: 'Shared with Me', icon: Users, path: '/dashboard?view=shared' },
    { id: 'favorites', label: 'Favorites', icon: Star, path: '/dashboard?view=favorites' },
    { id: 'recent', label: 'Recent', icon: Clock, path: '/dashboard?view=recent' },
    { id: 'trash', label: 'Trash', icon: Trash2, path: '/dashboard?view=trash' },
  ];

  const workspaceItems = [
    { id: 'team', label: 'Team Workspace', icon: UserPlus, path: '/team' },
    { id: 'activity', label: 'Activity', icon: Activity, path: '/activity' },
    { id: 'settings', label: 'Settings', icon: Settings, path: '/settings' },
  ];

  const handleNav = (path) => {
    navigate(path);
    if (onCloseMobile) onCloseMobile();
  };

  const handleLogout = async () => {
    try {
      await logout();
      navigate('/login');
    } catch {
      // handled in AuthContext
    }
  };

  return (
    <>
      {isOpenMobile && (
        <div
          className="sidebar-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside className={`workspace-sidebar ${isOpenMobile ? 'is-mobile-open' : ''}`}>
        <div className="sidebar-top">
          <div className="sidebar-header">
            <button
              type="button"
              className="sidebar-logo-btn"
              onClick={() => handleNav('/dashboard')}
            >
              <BrandLogo size={28} />
            </button>
            <button
              type="button"
              className="icon-btn mobile-only-btn"
              onClick={onCloseMobile}
              aria-label="Close navigation"
            >
              <X size={18} />
            </button>
          </div>

          <button
            type="button"
            className="btn btn-primary btn-full sidebar-new-btn"
            onClick={() => {
              onCreateDocument?.();
              onCloseMobile?.();
            }}
          >
            <Plus size={16} />
            New Document
          </button>
        </div>

        <nav className="sidebar-scroll" aria-label="Workspace navigation">
          <div className="sidebar-section">
            <div className="sidebar-section-label">Workspace</div>
            <ul className="sidebar-nav-list">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive =
                  isDashboard &&
                  !activeFolderId &&
                  (item.id === 'home'
                    ? !searchParams.get('view') || currentView === 'home'
                    : currentView === item.id);
                const count = documentCounts[item.id];
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`sidebar-nav-item ${isActive ? 'is-active' : ''}`}
                      onClick={() => handleNav(item.path)}
                    >
                      <Icon size={16} />
                      <span className="sidebar-nav-label">{item.label}</span>
                      {typeof count === 'number' && count > 0 && (
                        <span className="sidebar-count">{count}</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="sidebar-section">
            <div className="sidebar-section-header">
              <span className="sidebar-section-label">Folders</span>
              {onCreateFolder && (
                <button
                  type="button"
                  className="icon-btn icon-btn-sm"
                  onClick={onCreateFolder}
                  title="Create folder"
                  aria-label="Create folder"
                >
                  <FolderPlus size={14} />
                </button>
              )}
            </div>
            {folders.length === 0 ? (
              <p className="sidebar-empty-hint">No folders yet</p>
            ) : (
              <ul className="sidebar-nav-list">
                {folders.map((folder) => {
                  const isFolderActive = isDashboard && activeFolderId === folder.id;
                  return (
                    <li key={folder.id} className="sidebar-folder-row">
                      <button
                        type="button"
                        className={`sidebar-nav-item ${isFolderActive ? 'is-active' : ''}`}
                        onClick={() => {
                          if (onSelectFolder) {
                            onSelectFolder(folder.id);
                          } else {
                            handleNav(`/dashboard?folder=${encodeURIComponent(folder.id)}`);
                          }
                          onCloseMobile?.();
                        }}
                      >
                        <Folder
                          size={15}
                          style={{ color: folder.color || '#635BFF', flexShrink: 0 }}
                        />
                        <span className="sidebar-nav-label">{folder.name}</span>
                      </button>
                      {(onRenameFolder || onDeleteFolder) && (
                        <div className="folder-menu-wrap">
                          <button
                            type="button"
                            className="icon-btn icon-btn-sm folder-menu-trigger"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFolderMenuId((prev) =>
                                prev === folder.id ? null : folder.id
                              );
                            }}
                            aria-label={`Folder options for ${folder.name}`}
                          >
                            <MoreHorizontal size={14} />
                          </button>
                          {folderMenuId === folder.id && (
                            <div className="dropdown-menu dropdown-menu-sm">
                              {onRenameFolder && (
                                <button
                                  type="button"
                                  className="dropdown-item"
                                  onClick={() => {
                                    setFolderMenuId(null);
                                    onRenameFolder(folder);
                                  }}
                                >
                                  <Edit2 size={13} /> Rename
                                </button>
                              )}
                              {onDeleteFolder && (
                                <button
                                  type="button"
                                  className="dropdown-item is-danger"
                                  onClick={() => {
                                    setFolderMenuId(null);
                                    onDeleteFolder(folder);
                                  }}
                                >
                                  <Trash2 size={13} /> Delete
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="sidebar-section">
            <div className="sidebar-section-label">Collaboration</div>
            <ul className="sidebar-nav-list">
              {workspaceItems.map((item) => {
                const Icon = item.icon;
                const isActive = location.pathname === item.path;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`sidebar-nav-item ${isActive ? 'is-active' : ''}`}
                      onClick={() => handleNav(item.path)}
                    >
                      <Icon size={16} />
                      <span className="sidebar-nav-label">{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user-card">
            <Avatar
              name={userProfile?.displayName || currentUser?.displayName}
              email={currentUser?.email}
              src={currentUser?.photoURL}
              size={34}
              online
            />
            <div className="sidebar-user-meta">
              <div className="sidebar-user-name">
                {userProfile?.displayName ||
                  currentUser?.displayName ||
                  currentUser?.email?.split('@')[0]}
              </div>
              <div className="sidebar-user-email">{currentUser?.email}</div>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
