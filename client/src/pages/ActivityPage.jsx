import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  Menu,
  FilePlus,
  Edit3,
  Share2,
  UserPlus,
  Trash2,
  RotateCcw,
  RefreshCw,
} from 'lucide-react';
import { Sidebar } from '../components/Sidebar';
import { Avatar } from '../components/Avatar';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { documentApi } from '../services/apiClient';
import { listActivities, listFolders } from '../services/firestoreService';
import { formatFullDateTime, formatRelativeTime } from '../utils/formatters';

const ACTION_META = {
  document_created: { label: 'Created document', icon: FilePlus, tone: 'indigo' },
  document_edited: { label: 'Edited document', icon: Edit3, tone: 'blue' },
  document_shared: { label: 'Updated sharing', icon: Share2, tone: 'purple' },
  collaborator_invited: { label: 'Invited collaborator', icon: UserPlus, tone: 'green' },
  document_deleted: { label: 'Moved to Trash', icon: Trash2, tone: 'red' },
  document_restored: { label: 'Restored document', icon: RotateCcw, tone: 'green' },
  document_permanently_deleted: {
    label: 'Permanently deleted',
    icon: Trash2,
    tone: 'red',
  },
};

export function ActivityPage() {
  const { currentUser } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [folders, setFolders] = useState([]);
  const [activities, setActivities] = useState([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const loadActivities = useCallback(async () => {
    if (!currentUser) return;
    setLoading(true);
    try {
      const [actList, folderList] = await Promise.all([
        listActivities(currentUser, 60),
        listFolders(currentUser.uid).catch(() => []),
      ]);
      setActivities(actList);
      setFolders(folderList);
    } catch (err) {
      toast.error(err.message || 'Could not load activity history.');
    } finally {
      setLoading(false);
    }
  }, [currentUser, toast]);

  useEffect(() => {
    loadActivities();
  }, [loadActivities]);

  const filteredActivities = useMemo(() => {
    if (filter === 'all') return activities;
    if (filter === 'sharing') {
      return activities.filter((a) =>
        ['document_shared', 'collaborator_invited'].includes(a.action)
      );
    }
    if (filter === 'trash') {
      return activities.filter((a) =>
        ['document_deleted', 'document_restored', 'document_permanently_deleted'].includes(
          a.action
        )
      );
    }
    return activities.filter((a) => a.action === filter);
  }, [activities, filter]);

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
              <Activity size={18} className="text-primary" />
              <span>Workspace Activity</span>
            </div>
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={loadActivities}
            >
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
        </header>

        <div className="workspace-content">
          <div className="page-header-row">
            <div>
              <h1 className="page-title">Activity Log</h1>
              <p className="page-subtitle">
                Real-time audit trail of document creation, edits, sharing, and recovery.
              </p>
            </div>

            <div className="filter-pills">
              {[
                { id: 'all', label: 'All' },
                { id: 'document_created', label: 'Created' },
                { id: 'document_edited', label: 'Edited' },
                { id: 'sharing', label: 'Shared' },
                { id: 'trash', label: 'Trash & Restore' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`filter-pill ${filter === item.id ? 'is-active' : ''}`}
                  onClick={() => setFilter(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <section className="panel-card">
            {loading ? (
              <p className="muted-text">Loading activity history...</p>
            ) : filteredActivities.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">
                  <Activity size={26} />
                </div>
                <h3>No activity recorded yet</h3>
                <p>
                  Actions like creating, editing, sharing, or restoring documents will
                  appear here.
                </p>
              </div>
            ) : (
              <ul className="activity-timeline">
                {filteredActivities.map((item) => {
                  const meta = ACTION_META[item.action] || {
                    label: item.action,
                    icon: Activity,
                    tone: 'indigo',
                  };
                  const Icon = meta.icon;
                  const isDeletedForever =
                    item.action === 'document_permanently_deleted';

                  return (
                    <li key={item.id} className="activity-row">
                      <div className={`activity-icon activity-tone-${meta.tone}`}>
                        <Icon size={15} />
                      </div>
                      <Avatar
                        name={item.userName}
                        email={item.userEmail}
                        size={32}
                      />
                      <div className="activity-body">
                        <div className="activity-sentence">
                          <strong>{item.userName || item.userEmail}</strong>{' '}
                          <span className="muted-text">{meta.label.toLowerCase()}</span>{' '}
                          {isDeletedForever ? (
                            <span className="activity-doc-deleted">
                              {item.documentTitle}
                            </span>
                          ) : (
                            <Link
                              to={`/doc/${item.documentId}`}
                              className="activity-doc-link"
                            >
                              {item.documentTitle}
                            </Link>
                          )}
                        </div>
                        {item.details && (
                          <div className="activity-details">{item.details}</div>
                        )}
                      </div>
                      <div
                        className="activity-time"
                        title={formatFullDateTime(item.createdAt)}
                      >
                        {formatRelativeTime(item.createdAt)}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
