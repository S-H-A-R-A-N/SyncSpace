import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Search,
  Plus,
  Menu,
  FileText,
  Users,
  Activity,
  FolderPlus,
  X,
  AlertCircle,
  RefreshCw,
  Star,
  Clock,
  Trash2,
  Folder,
} from 'lucide-react';
import { Sidebar } from '../components/Sidebar';
import { DocumentCard } from '../components/DocumentCard';
import { ShareModal } from '../components/ShareModal';
import { Avatar } from '../components/Avatar';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { documentApi } from '../services/apiClient';
import {
  createFolder,
  deleteFolder,
  listActivities,
  listFolders,
  listUserWorkspaces,
  renameFolder,
} from '../services/firestoreService';
import { formatRelativeTime } from '../utils/formatters';

const FOLDER_COLORS = ['#635BFF', '#0EA5E9', '#10B981', '#F59E0B', '#EC4899', '#8B5CF6'];

export function DashboardPage() {
  const { currentUser, userProfile } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const location = useLocation();

  const [documents, setDocuments] = useState([]);
  const [folders, setFolders] = useState([]);
  const [workspaces, setWorkspaces] = useState([]);
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creatingDoc, setCreatingDoc] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('all'); // all | mine | shared
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Modals
  const [shareDoc, setShareDoc] = useState(null);
  const [moveDoc, setMoveDoc] = useState(null);
  const [folderModal, setFolderModal] = useState(null); // { mode: 'create' | 'rename', folder?, name, color }

  const searchParams = new URLSearchParams(location.search);
  const activeView = searchParams.get('view') || 'home';
  const activeFolderId = searchParams.get('folder') || null;

  const loadWorkspaceData = useCallback(async () => {
    if (!currentUser) return;
    setLoading(true);
    setError('');
    try {
      const [docRes, folderList, wsList, actList] = await Promise.all([
        documentApi.list({ trashed: 'true' }),
        listFolders(currentUser.uid).catch(() => []),
        listUserWorkspaces(currentUser).catch(() => []),
        listActivities(currentUser, 15).catch(() => []),
      ]);
      setDocuments(docRes.documents || []);
      setFolders(folderList);
      setWorkspaces(wsList);
      setActivities(actList);
    } catch (err) {
      setError(
        err.message ||
          'Unable to connect to the SyncSpace server. Ensure the backend is running.'
      );
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  const activeDocs = useMemo(() => documents.filter((d) => !d.isTrashed), [documents]);
  const trashedDocs = useMemo(() => documents.filter((d) => d.isTrashed), [documents]);
  const myDocs = useMemo(
    () => activeDocs.filter((d) => d.ownerId === currentUser?.uid),
    [activeDocs, currentUser]
  );
  const sharedDocs = useMemo(
    () => activeDocs.filter((d) => d.ownerId !== currentUser?.uid),
    [activeDocs, currentUser]
  );
  const favoriteDocs = useMemo(
    () => activeDocs.filter((d) => d.isFavorite),
    [activeDocs]
  );

  const teamMembersCount = useMemo(() => {
    const emails = new Set();
    workspaces.forEach((ws) => {
      (ws.members || []).forEach((m) => {
        if (m.email) emails.add(m.email.toLowerCase());
      });
    });
    return Math.max(1, emails.size);
  }, [workspaces]);

  const folderMap = useMemo(() => {
    const map = new Map();
    folders.forEach((f) => map.set(f.id, f));
    return map;
  }, [folders]);

  const filteredDocuments = useMemo(() => {
    let baseList = activeDocs;

    if (activeFolderId) {
      baseList = activeDocs.filter((d) => d.folderId === activeFolderId);
    } else if (activeView === 'mine') {
      baseList = myDocs;
    } else if (activeView === 'shared') {
      baseList = sharedDocs;
    } else if (activeView === 'favorites') {
      baseList = favoriteDocs;
    } else if (activeView === 'trash') {
      baseList = trashedDocs;
    } else if (activeView === 'recent') {
      baseList = [...activeDocs].sort(
        (a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0)
      );
    }

    if (ownerFilter === 'mine') {
      baseList = baseList.filter((d) => d.ownerId === currentUser?.uid);
    } else if (ownerFilter === 'shared') {
      baseList = baseList.filter((d) => d.ownerId !== currentUser?.uid);
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      baseList = baseList.filter((d) => {
        const titleMatch = (d.title || '').toLowerCase().includes(q);
        const ownerMatch =
          (d.ownerName || '').toLowerCase().includes(q) ||
          (d.ownerEmail || '').toLowerCase().includes(q);
        const contentText = Array.isArray(d.content?.blocks)
          ? d.content.blocks.map((b) => b.text || '').join(' ').toLowerCase()
          : '';
        return titleMatch || ownerMatch || contentText.includes(q);
      });
    }

    return baseList;
  }, [
    activeDocs,
    myDocs,
    sharedDocs,
    favoriteDocs,
    trashedDocs,
    activeView,
    activeFolderId,
    ownerFilter,
    searchQuery,
    currentUser,
  ]);

  const handleCreateDocument = async (folderIdOverride = null) => {
    setCreatingDoc(true);
    try {
      const res = await documentApi.create({
        title: 'Untitled Document',
        folderId: folderIdOverride || activeFolderId || null,
      });
      toast.success('Document created.');
      navigate(`/doc/${res.document.id}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCreatingDoc(false);
    }
  };

  const handleRenameDocument = async (doc, newTitle) => {
    try {
      const res = await documentApi.update(doc.id, { title: newTitle });
      setDocuments((prev) => prev.map((d) => (d.id === doc.id ? res.document : d)));
      toast.success('Document renamed.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleToggleFavorite = async (doc) => {
    try {
      const res = await documentApi.update(doc.id, { isFavorite: !doc.isFavorite });
      setDocuments((prev) => prev.map((d) => (d.id === doc.id ? res.document : d)));
      toast.info(res.document.isFavorite ? 'Added to favorites.' : 'Removed from favorites.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDuplicate = async (doc) => {
    try {
      const res = await documentApi.duplicate(doc.id);
      setDocuments((prev) => [res.document, ...prev]);
      toast.success(`Created "${res.document.title}".`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleMoveToFolder = async (doc, folderId) => {
    try {
      const res = await documentApi.update(doc.id, { folderId });
      setDocuments((prev) => prev.map((d) => (d.id === doc.id ? res.document : d)));
      setMoveDoc(null);
      toast.success(folderId ? 'Document moved to folder.' : 'Removed from folder.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleTrash = async (doc) => {
    const ok = await confirm({
      title: 'Move document to Trash?',
      message: `"${doc.title}" will be moved to Trash. You can restore it later or delete it permanently.`,
      confirmLabel: 'Move to Trash',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      const updated = await documentApi.delete(doc.id, false);
      setDocuments((prev) => prev.map((d) => (d.id === doc.id ? updated : d)));
      toast.info('Document moved to Trash.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRestore = async (doc) => {
    try {
      const res = await documentApi.restore(doc.id);
      setDocuments((prev) => prev.map((d) => (d.id === doc.id ? res.document : d)));
      toast.success(`Restored "${doc.title}".`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handlePermanentDelete = async (doc) => {
    const ok = await confirm({
      title: 'Delete permanently?',
      message: `"${doc.title}" will be permanently deleted and cannot be recovered.`,
      confirmLabel: 'Delete Permanently',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      await documentApi.delete(doc.id, true);
      setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
      toast.success('Document permanently deleted.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSaveFolder = async (e) => {
    e.preventDefault();
    if (!folderModal?.name?.trim()) {
      toast.error('Folder name is required.');
      return;
    }

    try {
      if (folderModal.mode === 'create') {
        const created = await createFolder(currentUser.uid, {
          name: folderModal.name,
          color: folderModal.color,
        });
        setFolders((prev) =>
          [...prev, created].sort((a, b) => a.name.localeCompare(b.name))
        );
        toast.success(`Folder "${created.name}" created.`);
      } else {
        await renameFolder(folderModal.folder.id, folderModal.name);
        setFolders((prev) =>
          prev.map((f) =>
            f.id === folderModal.folder.id ? { ...f, name: folderModal.name.trim() } : f
          )
        );
        toast.success('Folder renamed.');
      }
      setFolderModal(null);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDeleteFolder = async (folder) => {
    const ok = await confirm({
      title: `Delete folder "${folder.name}"?`,
      message: 'Documents inside this folder will stay safe in My Documents.',
      confirmLabel: 'Delete Folder',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      await deleteFolder(folder.id);
      setFolders((prev) => prev.filter((f) => f.id !== folder.id));
      if (activeFolderId === folder.id) {
        navigate('/dashboard');
      }
      toast.info(`Folder "${folder.name}" deleted.`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const viewTitle = useMemo(() => {
    if (activeFolderId) {
      return folderMap.get(activeFolderId)?.name || 'Folder';
    }
    switch (activeView) {
      case 'mine':
        return 'My Documents';
      case 'shared':
        return 'Shared with Me';
      case 'favorites':
        return 'Favorites';
      case 'recent':
        return 'Recent Documents';
      case 'trash':
        return 'Trash';
      default:
        return 'Workspace Home';
    }
  }, [activeView, activeFolderId, folderMap]);

  const displayName =
    userProfile?.displayName ||
    currentUser?.displayName ||
    currentUser?.email?.split('@')[0] ||
    'there';

  const renderDocGrid = (docsList) => (
    <div className="doc-grid">
      {docsList.map((doc) => (
        <DocumentCard
          key={doc.id}
          doc={doc}
          folderName={doc.folderId ? folderMap.get(doc.folderId)?.name : null}
          onOpen={(d) => navigate(`/doc/${d.id}`)}
          onRename={handleRenameDocument}
          onToggleFavorite={handleToggleFavorite}
          onDuplicate={handleDuplicate}
          onMoveToFolder={(d) => setMoveDoc(d)}
          onShare={(d) => setShareDoc(d)}
          onTrash={handleTrash}
          onRestore={handleRestore}
          onPermanentDelete={handlePermanentDelete}
        />
      ))}
    </div>
  );

  const isHomeDefault =
    activeView === 'home' && !activeFolderId && !searchQuery.trim() && ownerFilter === 'all';

  return (
    <div className="workspace-shell">
      <Sidebar
        folders={folders}
        activeFolderId={activeFolderId}
        onSelectFolder={(fId) => navigate(`/dashboard?folder=${encodeURIComponent(fId)}`)}
        onCreateDocument={() => handleCreateDocument()}
        onCreateFolder={() =>
          setFolderModal({ mode: 'create', name: '', color: FOLDER_COLORS[0] })
        }
        onRenameFolder={(folder) =>
          setFolderModal({
            mode: 'rename',
            folder,
            name: folder.name,
            color: folder.color || FOLDER_COLORS[0],
          })
        }
        onDeleteFolder={handleDeleteFolder}
        isOpenMobile={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        documentCounts={{
          mine: myDocs.length,
          shared: sharedDocs.length,
          favorites: favoriteDocs.length,
          trash: trashedDocs.length,
        }}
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
            <div className="search-bar-wrap">
              <Search size={16} className="search-icon" />
              <input
                type="search"
                className="search-input"
                placeholder="Search documents by title, content, or owner..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search documents"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="icon-btn icon-btn-sm"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                setFolderModal({ mode: 'create', name: '', color: FOLDER_COLORS[0] })
              }
            >
              <FolderPlus size={15} />
              <span className="hide-xs">New Folder</span>
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => handleCreateDocument()}
              disabled={creatingDoc}
            >
              <Plus size={16} />
              <span>{creatingDoc ? 'Creating...' : 'Create New Document'}</span>
            </button>
          </div>
        </header>

        <div className="workspace-content">
          <div className="page-header-row">
            <div>
              <h1 className="page-title">
                {activeView === 'home' && !activeFolderId
                  ? `Welcome back, ${displayName}`
                  : viewTitle}
              </h1>
              <p className="page-subtitle">
                {activeView === 'home' && !activeFolderId
                  ? 'Pick up where you left off or start a fresh collaborative document.'
                  : `${filteredDocuments.length} ${
                      filteredDocuments.length === 1 ? 'document' : 'documents'
                    }`}
              </p>
            </div>

            <div className="filter-pills">
              <button
                type="button"
                className={`filter-pill ${ownerFilter === 'all' ? 'is-active' : ''}`}
                onClick={() => setOwnerFilter('all')}
              >
                All
              </button>
              <button
                type="button"
                className={`filter-pill ${ownerFilter === 'mine' ? 'is-active' : ''}`}
                onClick={() => setOwnerFilter('mine')}
              >
                Owned by me
              </button>
              <button
                type="button"
                className={`filter-pill ${ownerFilter === 'shared' ? 'is-active' : ''}`}
                onClick={() => setOwnerFilter('shared')}
              >
                Shared
              </button>
            </div>
          </div>

          {activeView === 'home' && !activeFolderId && (
            <section className="stats-grid" aria-label="Workspace statistics">
              <div className="stat-card">
                <div className="stat-icon stat-icon-indigo">
                  <FileText size={18} />
                </div>
                <div>
                  <div className="stat-value">{activeDocs.length}</div>
                  <div className="stat-label">Total Documents</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon stat-icon-blue">
                  <Users size={18} />
                </div>
                <div>
                  <div className="stat-value">{sharedDocs.length}</div>
                  <div className="stat-label">Shared Documents</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon stat-icon-green">
                  <Activity size={18} />
                </div>
                <div>
                  <div className="stat-value">{activities.length}</div>
                  <div className="stat-label">
                    {activities[0]
                      ? `Last edit ${formatRelativeTime(activities[0].createdAt)}`
                      : 'Recent Activity'}
                  </div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon stat-icon-purple">
                  <Avatar
                    name={displayName}
                    email={currentUser?.email}
                    src={currentUser?.photoURL}
                    size={26}
                  />
                </div>
                <div>
                  <div className="stat-value">{teamMembersCount}</div>
                  <div className="stat-label">Team Members</div>
                </div>
              </div>
            </section>
          )}

          {error && (
            <div className="alert alert-error" style={{ marginBottom: 20 }}>
              <AlertCircle size={18} />
              <div style={{ flex: 1 }}>
                <strong>Could not load documents:</strong> {error}
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={loadWorkspaceData}
              >
                <RefreshCw size={14} /> Retry
              </button>
            </div>
          )}

          {loading ? (
            <div className="doc-grid">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="doc-card skeleton-card" aria-hidden="true">
                  <div className="skeleton-line w-40" />
                  <div className="skeleton-line w-80" />
                  <div className="skeleton-line w-60" />
                </div>
              ))}
            </div>
          ) : isHomeDefault ? (
            activeDocs.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">
                  <FileText size={28} />
                </div>
                <h3>No documents yet</h3>
                <p>
                  Create your first SyncSpace document to start writing with Draft.js and
                  collaborating in real time.
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleCreateDocument()}
                >
                  <Plus size={16} /> Create New Document
                </button>
              </div>
            ) : (
              <div className="dashboard-sections">
                {favoriteDocs.length > 0 && (
                  <section className="dashboard-section">
                    <div className="section-header">
                      <h2 className="section-title">
                        <Star size={16} className="text-amber" /> Favorites
                      </h2>
                    </div>
                    {renderDocGrid(favoriteDocs.slice(0, 4))}
                  </section>
                )}

                <section className="dashboard-section">
                  <div className="section-header">
                    <h2 className="section-title">
                      <Clock size={16} /> Recent Documents
                    </h2>
                  </div>
                  {renderDocGrid(activeDocs.slice(0, 8))}
                </section>

                {sharedDocs.length > 0 && (
                  <section className="dashboard-section">
                    <div className="section-header">
                      <h2 className="section-title">
                        <Users size={16} /> Shared with Me
                      </h2>
                    </div>
                    {renderDocGrid(sharedDocs)}
                  </section>
                )}
              </div>
            )
          ) : filteredDocuments.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon">
                {activeView === 'trash' ? <Trash2 size={28} /> : <Search size={28} />}
              </div>
              <h3>
                {searchQuery
                  ? `No results for "${searchQuery}"`
                  : activeView === 'trash'
                  ? 'Trash is empty'
                  : 'No documents in this view'}
              </h3>
              <p>
                {searchQuery
                  ? 'Try adjusting your search keywords or clearing filters.'
                  : activeView === 'trash'
                  ? 'Deleted documents appear here so you can restore them later.'
                  : 'Create a new document or invite teammates to collaborate.'}
              </p>
              {searchQuery ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setSearchQuery('');
                    setOwnerFilter('all');
                  }}
                >
                  Clear filters
                </button>
              ) : (
                activeView !== 'trash' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => handleCreateDocument()}
                  >
                    <Plus size={16} /> Create New Document
                  </button>
                )
              )}
            </div>
          ) : (
            renderDocGrid(filteredDocuments)
          )}
        </div>
      </main>

      {shareDoc && (
        <ShareModal
          document={shareDoc}
          onClose={() => setShareDoc(null)}
          onUpdated={(updated) => {
            setShareDoc(updated);
            setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
          }}
        />
      )}

      {moveDoc && (
        <div
          className="modal-backdrop"
          onClick={() => setMoveDoc(null)}
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-card modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Move &ldquo;{moveDoc.title}&rdquo;</h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setMoveDoc(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <div className="folder-picker-list">
                <button
                  type="button"
                  className={`folder-picker-item ${!moveDoc.folderId ? 'is-selected' : ''}`}
                  onClick={() => handleMoveToFolder(moveDoc, null)}
                >
                  <FileText size={16} />
                  <span>No Folder (Root Workspace)</span>
                </button>
                {folders.map((folder) => (
                  <button
                    key={folder.id}
                    type="button"
                    className={`folder-picker-item ${
                      moveDoc.folderId === folder.id ? 'is-selected' : ''
                    }`}
                    onClick={() => handleMoveToFolder(moveDoc, folder.id)}
                  >
                    <Folder size={16} style={{ color: folder.color || '#635BFF' }} />
                    <span>{folder.name}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {folderModal && (
        <div
          className="modal-backdrop"
          onClick={() => setFolderModal(null)}
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-card modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{folderModal.mode === 'create' ? 'Create Folder' : 'Rename Folder'}</h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setFolderModal(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveFolder}>
              <div className="modal-body">
                <div className="form-field">
                  <label htmlFor="folder-name-input">Folder name</label>
                  <input
                    id="folder-name-input"
                    type="text"
                    className="input-control"
                    placeholder="e.g., Product Specs"
                    value={folderModal.name}
                    onChange={(e) =>
                      setFolderModal((prev) => ({ ...prev, name: e.target.value }))
                    }
                    autoFocus
                  />
                </div>
                {folderModal.mode === 'create' && (
                  <div className="form-field" style={{ marginTop: 14 }}>
                    <label>Folder color</label>
                    <div className="color-dot-row">
                      {FOLDER_COLORS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          className={`color-dot-btn ${
                            folderModal.color === hex ? 'is-selected' : ''
                          }`}
                          style={{ backgroundColor: hex }}
                          onClick={() =>
                            setFolderModal((prev) => ({ ...prev, color: hex }))
                          }
                          aria-label={`Select color ${hex}`}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setFolderModal(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  {folderModal.mode === 'create' ? 'Create Folder' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
