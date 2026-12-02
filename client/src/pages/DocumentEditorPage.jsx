import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Editor, EditorState, RichUtils, getDefaultKeyBinding } from 'draft-js';
import 'draft-js/dist/Draft.css';
import {
  ArrowLeft,
  Save,
  Share2,
  Star,
  Users,
  CheckCircle2,
  RefreshCw,
  AlertTriangle,
  WifiOff,
  Lock,
  FileWarning,
  Eye,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { documentApi } from '../services/apiClient';
import { useCollaboration } from '../hooks/useCollaboration';
import { EditorToolbar } from '../components/EditorToolbar';
import { CollaboratorsPanel } from '../components/CollaboratorsPanel';
import { ShareModal } from '../components/ShareModal';
import { Avatar } from '../components/Avatar';
import {
  CUSTOM_STYLE_MAP,
  applyExclusiveInlineStyle,
  blockStyleFn,
  createEditorStateFromRaw,
  getDocumentStats,
  serializeEditorStateToRaw,
  setBlockAlignment,
} from '../utils/draftUtils';
import { formatRelativeTime } from '../utils/formatters';

export function DocumentEditorPage() {
  const { id: documentId } = useParams();
  const navigate = useNavigate();
  const { currentUser, getIdToken } = useAuth();
  const toast = useToast();

  const [doc, setDoc] = useState(null);
  const [title, setTitle] = useState('');
  const [editorState, setEditorState] = useState(() => EditorState.createEmpty());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null); // { status, message, code }

  const [saveState, setSaveState] = useState('saved'); // saved | saving | unsaved | failed
  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [version, setVersion] = useState(1);
  const [conflict, setConflict] = useState(null);

  const [showShareModal, setShowShareModal] = useState(false);
  const [showCollabPanel, setShowCollabPanel] = useState(true);

  const editorRef = useRef(null);
  const versionRef = useRef(1);
  const titleRef = useRef('');
  const editorStateRef = useRef(editorState);
  const isApplyingRemoteRef = useRef(false);
  const emitDebounceRef = useRef(null);
  const autosaveFallbackRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const lastMutationIdRef = useRef(null);

  useEffect(() => {
    versionRef.current = version;
  }, [version]);

  useEffect(() => {
    titleRef.current = title;
  }, [title]);

  useEffect(() => {
    editorStateRef.current = editorState;
  }, [editorState]);

  const canEdit = doc?.userRole === 'OWNER' || doc?.userRole === 'EDITOR';

  // Load initial document from backend REST API
  useEffect(() => {
    let active = true;
    async function fetchDoc() {
      setLoading(true);
      setLoadError(null);
      try {
        const res = await documentApi.get(documentId);
        if (!active) return;
        const fetched = res.document;
        setDoc(fetched);
        setTitle(fetched.title || 'Untitled Document');
        titleRef.current = fetched.title || 'Untitled Document';
        const initialVersion = fetched.version || 1;
        setVersion(initialVersion);
        versionRef.current = initialVersion;
        setLastSavedAt(fetched.updatedAt || null);

        isApplyingRemoteRef.current = true;
        setEditorState(createEditorStateFromRaw(fetched.content));
        isApplyingRemoteRef.current = false;
        setSaveState('saved');
      } catch (err) {
        if (!active) return;
        setLoadError({
          status: err.status || 500,
          code: err.code || 'LOAD_ERROR',
          message: err.message || 'Unable to load document.',
        });
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchDoc();
    return () => {
      active = false;
    };
  }, [documentId]);

  const applyRemoteSnapshot = useCallback((rawContent, remoteTitle, remoteVersion) => {
    isApplyingRemoteRef.current = true;
    setEditorState((prev) => {
      const prevSelection = prev.getSelection();
      const nextBase = createEditorStateFromRaw(rawContent);
      // Preserve selection safely if the block keys still exist
      const nextContent = nextBase.getCurrentContent();
      const startKey = prevSelection.getStartKey();
      const endKey = prevSelection.getEndKey();
      if (nextContent.getBlockForKey(startKey) && nextContent.getBlockForKey(endKey)) {
        const startBlockLen = nextContent.getBlockForKey(startKey).getLength();
        const endBlockLen = nextContent.getBlockForKey(endKey).getLength();
        const safeSelection = prevSelection.merge({
          anchorOffset: Math.min(prevSelection.getAnchorOffset(), startBlockLen),
          focusOffset: Math.min(prevSelection.getFocusOffset(), endBlockLen),
        });
        return EditorState.acceptSelection(nextBase, safeSelection);
      }
      return nextBase;
    });
    if (typeof remoteTitle === 'string') {
      setTitle(remoteTitle);
      titleRef.current = remoteTitle;
    }
    if (typeof remoteVersion === 'number') {
      setVersion(remoteVersion);
      versionRef.current = remoteVersion;
    }
    isApplyingRemoteRef.current = false;
    setSaveState('saved');
    setLastSavedAt(new Date().toISOString());
  }, []);

  const handleSyncState = useCallback(
    (syncPayload) => {
      if (syncPayload.role) {
        setDoc((prev) => (prev ? { ...prev, userRole: syncPayload.role } : prev));
      }
      if (
        typeof syncPayload.version === 'number' &&
        syncPayload.version >= versionRef.current
      ) {
        applyRemoteSnapshot(syncPayload.content, syncPayload.title, syncPayload.version);
      }
    },
    [applyRemoteSnapshot]
  );

  const handleRemoteUpdate = useCallback(
    (payload) => {
      if (payload.clientMutationId && payload.clientMutationId === lastMutationIdRef.current) {
        return;
      }
      applyRemoteSnapshot(payload.content, payload.title, payload.version);
    },
    [applyRemoteSnapshot]
  );

  const handleRoleUpdated = useCallback(
    (newRole) => {
      setDoc((prev) => (prev ? { ...prev, userRole: newRole } : prev));
      toast.info(`Your access level changed to ${newRole}.`);
    },
    [toast]
  );

  const handleConflict = useCallback(
    (conflictPayload) => {
      setConflict(conflictPayload);
      setSaveState('failed');
      toast.warning(
        'A newer version exists on the server. Choose how to resolve the conflict.',
        'Version Conflict'
      );
    },
    [toast]
  );

  const handleCollaborationError = useCallback(
    (errPayload) => {
      if (errPayload?.code === 'ACCESS_REVOKED' || errPayload?.code === 'FORBIDDEN') {
        setLoadError({
          status: 403,
          code: errPayload.code,
          message: errPayload.message || 'You no longer have access to this document.',
        });
      } else if (errPayload?.code === 'ROOM_CLOSED') {
        toast.error(errPayload.message || 'Document was deleted.');
        navigate('/dashboard');
      } else if (errPayload?.message) {
        toast.error(errPayload.message);
      }
    },
    [navigate, toast]
  );

  const {
    connectionStatus,
    participants,
    typingUsers,
    lastPersistedAt,
    emitDocumentUpdate,
    emitEditingStatus,
  } = useCollaboration({
    documentId,
    enabled: Boolean(doc && !loadError && currentUser),
    getIdToken,
    onRemoteUpdate: handleRemoteUpdate,
    onSyncState: handleSyncState,
    onRoleUpdated: handleRoleUpdated,
    onConflict: handleConflict,
    onError: handleCollaborationError,
  });

  useEffect(() => {
    if (lastPersistedAt) {
      setLastSavedAt(lastPersistedAt);
      setSaveState('saved');
    }
  }, [lastPersistedAt]);

  // Manual or REST fallback save
  const persistViaRest = useCallback(
    async ({ force = false, customTitle, customEditorState } = {}) => {
      if (!canEdit) return;
      setSaveState('saving');
      const rawContent = serializeEditorStateToRaw(
        customEditorState || editorStateRef.current
      );
      const nextTitle = (customTitle ?? titleRef.current).trim() || 'Untitled Document';

      try {
        const res = await documentApi.update(documentId, {
          title: nextTitle,
          content: rawContent,
          expectedVersion: force ? undefined : versionRef.current,
          force,
        });
        setDoc(res.document);
        setVersion(res.document.version);
        versionRef.current = res.document.version;
        setLastSavedAt(res.document.updatedAt || new Date().toISOString());
        setSaveState('saved');
        setConflict(null);

        // Also broadcast over Socket.IO if connected so peers stay aligned
        await emitDocumentUpdate({
          content: rawContent,
          title: nextTitle,
          baseVersion: res.document.version,
          force: true,
        });
      } catch (err) {
        if (err.status === 409 && err.details) {
          setConflict(err.details);
          setSaveState('failed');
          toast.warning('Save paused due to version conflict.');
        } else {
          setSaveState('failed');
          toast.error(err.message || 'Failed to save document.');
        }
      }
    },
    [canEdit, documentId, emitDocumentUpdate, toast]
  );

  const scheduleRealtimeSync = useCallback(
    (nextEditorState, nextTitle) => {
      if (!canEdit || isApplyingRemoteRef.current) return;

      setSaveState('unsaved');

      if (emitDebounceRef.current) clearTimeout(emitDebounceRef.current);
      if (autosaveFallbackRef.current) clearTimeout(autosaveFallbackRef.current);

      // Signal active editing status
      emitEditingStatus(true);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        emitEditingStatus(false);
      }, 1500);

      emitDebounceRef.current = setTimeout(async () => {
        const raw = serializeEditorStateToRaw(nextEditorState);
        const mutationId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        lastMutationIdRef.current = mutationId;
        setSaveState('saving');

        const ack = await emitDocumentUpdate({
          content: raw,
          title: nextTitle,
          baseVersion: versionRef.current,
          clientMutationId: mutationId,
        });

        if (ack?.ok) {
          if (typeof ack.version === 'number') {
            setVersion(ack.version);
            versionRef.current = ack.version;
          }
          setLastSavedAt(ack.updatedAt || new Date().toISOString());
          setSaveState('saved');
        } else if (ack?.offline) {
          // Fallback to REST autosave if socket is disconnected
          autosaveFallbackRef.current = setTimeout(() => {
            persistViaRest({ customTitle: nextTitle, customEditorState: nextEditorState });
          }, 800);
        }
      }, 280);
    },
    [canEdit, emitDocumentUpdate, emitEditingStatus, persistViaRest]
  );

  useEffect(() => {
    return () => {
      if (emitDebounceRef.current) clearTimeout(emitDebounceRef.current);
      if (autosaveFallbackRef.current) clearTimeout(autosaveFallbackRef.current);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, []);

  const handleEditorChange = (nextState) => {
    const contentChanged =
      nextState.getCurrentContent() !== editorStateRef.current.getCurrentContent();
    setEditorState(nextState);
    if (contentChanged && !isApplyingRemoteRef.current && canEdit) {
      scheduleRealtimeSync(nextState, titleRef.current);
    }
  };

  const handleTitleChange = (e) => {
    const nextTitle = e.target.value;
    setTitle(nextTitle);
    titleRef.current = nextTitle;
    if (canEdit) {
      scheduleRealtimeSync(editorStateRef.current, nextTitle);
    }
  };

  const handleKeyCommand = (command, currentState) => {
    if (command === 'syncspace-save') {
      persistViaRest();
      return 'handled';
    }
    if (!canEdit) return 'not-handled';
    const nextState = RichUtils.handleKeyCommand(currentState, command);
    if (nextState) {
      handleEditorChange(nextState);
      return 'handled';
    }
    return 'not-handled';
  };

  const keyBindingFn = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      return 'syncspace-save';
    }
    return getDefaultKeyBinding(e);
  };

  const handleTab = (e) => {
    if (!canEdit) return;
    const nextState = RichUtils.onTab(e, editorState, 4);
    if (nextState !== editorState) {
      handleEditorChange(nextState);
    }
  };

  const handleToggleFavorite = async () => {
    if (!doc) return;
    try {
      const res = await documentApi.update(doc.id, { isFavorite: !doc.isFavorite });
      setDoc(res.document);
      toast.info(res.document.isFavorite ? 'Added to favorites.' : 'Removed from favorites.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleResolveAcceptServer = () => {
    if (!conflict) return;
    applyRemoteSnapshot(
      conflict.serverContent,
      conflict.serverTitle,
      conflict.serverVersion
    );
    setConflict(null);
    toast.info('Loaded the latest server version.');
  };

  const handleResolveForceMine = async () => {
    if (!conflict) return;
    const targetVersion = conflict.serverVersion;
    versionRef.current = targetVersion;
    setVersion(targetVersion);
    setConflict(null);

    const raw = serializeEditorStateToRaw(editorStateRef.current);
    const ack = await emitDocumentUpdate({
      content: raw,
      title: titleRef.current,
      baseVersion: targetVersion,
      force: true,
    });
    if (ack?.ok) {
      setVersion(ack.version);
      versionRef.current = ack.version;
      setSaveState('saved');
      toast.success('Published your version as the latest revision.');
    } else {
      await persistViaRest({ force: true });
    }
  };

  const stats = useMemo(() => getDocumentStats(editorState), [editorState]);

  const activeTypersList = useMemo(
    () =>
      Object.entries(typingUsers)
        .filter(([uid]) => uid !== currentUser?.uid)
        .map(([, info]) => info.name),
    [typingUsers, currentUser]
  );

  if (loading) {
    return (
      <div className="fullscreen-loader">
        <div className="spinner" />
        <p>Loading document...</p>
      </div>
    );
  }

  if (loadError) {
    const isForbidden = loadError.status === 403 || loadError.code === 'PERMISSION_DENIED';
    const isNotFound = loadError.status === 404 || loadError.code === 'DOCUMENT_NOT_FOUND';
    return (
      <div className="error-page-shell">
        <div className="error-page-card">
          <div className="error-page-icon">
            {isForbidden ? <Lock size={30} /> : <FileWarning size={30} />}
          </div>
          <h1>
            {isForbidden
              ? 'Permission Denied'
              : isNotFound
              ? 'Document Not Found'
              : 'Unable to Open Document'}
          </h1>
          <p>{loadError.message}</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate('/dashboard')}
          >
            <ArrowLeft size={16} /> Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="editor-page-shell">
      <header className="editor-topbar">
        <div className="editor-topbar-left">
          <button
            type="button"
            className="icon-btn"
            onClick={() => navigate('/dashboard')}
            title="Back to Dashboard"
            aria-label="Back to Dashboard"
          >
            <ArrowLeft size={18} />
          </button>

          <input
            type="text"
            className="editor-title-input"
            value={title}
            onChange={handleTitleChange}
            onBlur={() => {
              if (canEdit) persistViaRest();
            }}
            readOnly={!canEdit}
            placeholder="Untitled Document"
            aria-label="Document title"
          />

          {!canEdit && (
            <span className="role-pill role-viewer">
              <Eye size={12} /> Read-Only
            </span>
          )}
        </div>

        <div className="editor-topbar-right">
          {/* Save & Sync Indicator */}
          <div className={`save-status-pill status-${saveState}`} aria-live="polite">
            {connectionStatus === 'offline' ? (
              <>
                <WifiOff size={13} />
                <span>Offline</span>
              </>
            ) : saveState === 'saving' ? (
              <>
                <RefreshCw size={13} className="spin" />
                <span>Saving...</span>
              </>
            ) : saveState === 'unsaved' ? (
              <span>Unsaved changes</span>
            ) : saveState === 'failed' ? (
              <>
                <AlertTriangle size={13} />
                <span>Save failed</span>
              </>
            ) : (
              <>
                <CheckCircle2 size={13} className="text-success" />
                <span>
                  Saved {lastSavedAt ? `· ${formatRelativeTime(lastSavedAt)}` : ''}
                </span>
              </>
            )}
          </div>

          {/* Live Presence Avatars */}
          <div className="editor-avatar-bar hide-xs">
            {participants.slice(0, 4).map((p) => (
              <Avatar
                key={p.socketId || p.uid}
                name={p.name}
                email={p.email}
                src={p.avatar}
                size={28}
                online={p.status !== 'idle'}
                title={`${p.name} (${p.role})`}
              />
            ))}
          </div>

          <button
            type="button"
            className={`icon-btn star-btn ${doc?.isFavorite ? 'is-starred' : ''}`}
            onClick={handleToggleFavorite}
            title={doc?.isFavorite ? 'Remove from favorites' : 'Favorite document'}
            aria-label="Toggle favorite"
          >
            <Star size={17} fill={doc?.isFavorite ? 'currentColor' : 'none'} />
          </button>

          {canEdit && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => persistViaRest()}
              disabled={saveState === 'saving'}
              title="Save now (Ctrl+S)"
            >
              <Save size={15} />
              <span className="hide-xs">Save</span>
            </button>
          )}

          {doc?.userRole === 'OWNER' && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setShowShareModal(true)}
            >
              <Share2 size={15} />
              <span>Share</span>
            </button>
          )}

          <button
            type="button"
            className={`icon-btn ${showCollabPanel ? 'is-active' : ''}`}
            onClick={() => setShowCollabPanel((v) => !v)}
            title="Toggle collaborators panel"
            aria-label="Toggle collaborators panel"
          >
            <Users size={18} />
          </button>
        </div>
      </header>

      {conflict && (
        <div className="conflict-banner" role="alert">
          <div className="conflict-banner-text">
            <AlertTriangle size={18} />
            <div>
              <strong>Sync conflict detected:</strong> Another collaborator saved revision v
              {conflict.serverVersion} while you were editing an older revision.
            </div>
          </div>
          <div className="conflict-banner-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleResolveAcceptServer}
            >
              Load Server Version (v{conflict.serverVersion})
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleResolveForceMine}
            >
              Overwrite with My Changes
            </button>
          </div>
        </div>
      )}

      <EditorToolbar
        editorState={editorState}
        readOnly={!canEdit}
        onToggleInlineStyle={(style) =>
          handleEditorChange(RichUtils.toggleInlineStyle(editorState, style))
        }
        onToggleBlockType={(blockType) =>
          handleEditorChange(RichUtils.toggleBlockType(editorState, blockType))
        }
        onSetAlignment={(align) =>
          handleEditorChange(setBlockAlignment(editorState, align))
        }
        onSelectColor={(colorStyle) =>
          handleEditorChange(
            applyExclusiveInlineStyle(editorState, 'COLOR_', colorStyle)
          )
        }
        onSelectHighlight={(highlightStyle) =>
          handleEditorChange(
            applyExclusiveInlineStyle(editorState, 'HIGHLIGHT_', highlightStyle)
          )
        }
        onUndo={() => handleEditorChange(EditorState.undo(editorState))}
        onRedo={() => handleEditorChange(EditorState.redo(editorState))}
      />

      <div className="editor-workspace-body">
        <div
          className="editor-canvas-scroll"
          onClick={() => {
            if (canEdit) editorRef.current?.focus();
          }}
        >
          <div className="editor-page-sheet">
            <div className="editor-sheet-meta">
              <span className="sheet-version">Version {version}</span>
              {activeTypersList.length > 0 && (
                <span className="sheet-typing-pill">
                  {activeTypersList.join(', ')}{' '}
                  {activeTypersList.length === 1 ? 'is' : 'are'} editing...
                </span>
              )}
            </div>

            <div className={`draft-editor-surface ${!canEdit ? 'is-readonly' : ''}`}>
              <Editor
                ref={editorRef}
                editorState={editorState}
                onChange={handleEditorChange}
                handleKeyCommand={handleKeyCommand}
                keyBindingFn={keyBindingFn}
                onTab={handleTab}
                customStyleMap={CUSTOM_STYLE_MAP}
                blockStyleFn={blockStyleFn}
                readOnly={!canEdit}
                placeholder="Start writing your ideas, specs, or meeting notes..."
                spellCheck
              />
            </div>
          </div>

          <footer className="editor-stats-footer">
            <span>{stats.wordCount} words</span>
            <span>·</span>
            <span>{stats.characterCount} characters</span>
            <span>·</span>
            <span>{stats.blockCount} blocks</span>
            {doc?.ownerName && (
              <>
                <span>·</span>
                <span>Owner: {doc.ownerName}</span>
              </>
            )}
          </footer>
        </div>

        {showCollabPanel && doc && (
          <CollaboratorsPanel
            document={doc}
            participants={participants}
            typingUsers={typingUsers}
            connectionStatus={connectionStatus}
            currentUserId={currentUser?.uid}
            onOpenShare={() => setShowShareModal(true)}
            onClose={() => setShowCollabPanel(false)}
          />
        )}
      </div>

      {showShareModal && doc && (
        <ShareModal
          document={doc}
          onClose={() => setShowShareModal(false)}
          onUpdated={(updated) => setDoc(updated)}
        />
      )}
    </div>
  );
}
