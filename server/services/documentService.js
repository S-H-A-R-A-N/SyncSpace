import { randomUUID } from 'crypto';

export const ROLES = {
  OWNER: 'OWNER',
  EDITOR: 'EDITOR',
  VIEWER: 'VIEWER',
};

export const LINK_ACCESS = {
  RESTRICTED: 'restricted',
  ANYONE_VIEW: 'anyone_view',
  ANYONE_EDIT: 'anyone_edit',
};

export const DEFAULT_DRAFT_CONTENT = {
  blocks: [
    {
      key: 'init1',
      text: '',
      type: 'unstyled',
      depth: 0,
      inlineStyleRanges: [],
      entityRanges: [],
      data: {},
    },
  ],
  entityMap: {},
};

/**
 * Resolves the effective role ('OWNER' | 'EDITOR' | 'VIEWER' | null)
 * for an authenticated user on a given document.
 */
export function resolveUserRole(docData, user) {
  if (!docData || !user) return null;

  const userUid = user.uid;
  const userEmail = (user.email || '').toLowerCase();

  if (docData.ownerId === userUid) {
    return ROLES.OWNER;
  }

  const collaborators = Array.isArray(docData.collaborators) ? docData.collaborators : [];
  const matched = collaborators.find(
    (c) =>
      (c.uid && c.uid === userUid) ||
      (c.email && userEmail && c.email.toLowerCase() === userEmail)
  );

  if (matched) {
    if (matched.role === ROLES.EDITOR || matched.role === ROLES.VIEWER) {
      return matched.role;
    }
    if (matched.role === ROLES.OWNER) {
      return ROLES.EDITOR;
    }
  }

  if (docData.linkAccess === LINK_ACCESS.ANYONE_EDIT) {
    return ROLES.EDITOR;
  }

  if (docData.linkAccess === LINK_ACCESS.ANYONE_VIEW) {
    return ROLES.VIEWER;
  }

  return null;
}

export function canEditRole(role) {
  return role === ROLES.OWNER || role === ROLES.EDITOR;
}

export function createHttpError(statusCode, message, code = undefined, details = undefined) {
  const error = new Error(message);
  error.statusCode = statusCode;
  if (code) error.code = code;
  if (details) error.details = details;
  return error;
}

function serializeTimestamp(value) {
  if (!value) return null;
  if (typeof value.toDate === 'function') {
    return value.toDate().toISOString();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  return value;
}

export function serializeDocument(id, data, userRole = null) {
  return {
    id,
    title: data.title || 'Untitled Document',
    icon: data.icon || 'FileText',
    content: data.content || DEFAULT_DRAFT_CONTENT,
    ownerId: data.ownerId,
    ownerEmail: data.ownerEmail || '',
    ownerName: data.ownerName || '',
    workspaceId: data.workspaceId || 'default',
    folderId: data.folderId || null,
    collaborators: Array.isArray(data.collaborators) ? data.collaborators : [],
    collaboratorEmails: Array.isArray(data.collaboratorEmails) ? data.collaboratorEmails : [],
    linkAccess: data.linkAccess || LINK_ACCESS.RESTRICTED,
    isFavorite: Boolean(data.isFavorite),
    isTrashed: Boolean(data.isTrashed),
    version: typeof data.version === 'number' ? data.version : 1,
    createdAt: serializeTimestamp(data.createdAt),
    updatedAt: serializeTimestamp(data.updatedAt),
    lastEditedBy: data.lastEditedBy || null,
    userRole,
  };
}

/**
 * Creates a document service bound to a Firestore-compatible database instance
 * (production Firestore Admin instance or test double).
 */
export function createDocumentService(getDbFn) {
  async function logActivity({
    user,
    action,
    documentId,
    documentTitle,
    workspaceId = 'default',
    details = '',
  }) {
    try {
      const db = getDbFn();
      const now = new Date().toISOString();
      await db.collection('activities').add({
        userId: user.uid,
        userName: user.name || user.email || 'User',
        userEmail: (user.email || '').toLowerCase(),
        action,
        documentId,
        documentTitle: documentTitle || 'Untitled Document',
        workspaceId,
        details,
        createdAt: now,
      });
    } catch (err) {
      // Activity logging failure should not break primary document operations
      console.warn('[SyncSpace] Activity log write skipped:', err.message);
    }
  }

  async function getRawDocument(docId) {
    const db = getDbFn();
    const docRef = db.collection('documents').doc(docId);
    const snap = await docRef.get();
    if (!snap.exists) {
      throw createHttpError(404, 'Document not found', 'DOCUMENT_NOT_FOUND');
    }
    return { docRef, data: snap.data() };
  }

  async function listDocuments(user, query = {}) {
    const db = getDbFn();
    const userEmail = (user.email || '').toLowerCase();

    const [ownedSnap, sharedEmailSnap] = await Promise.all([
      db.collection('documents').where('ownerId', '==', user.uid).get(),
      userEmail
        ? db.collection('documents').where('collaboratorEmails', 'array-contains', userEmail).get()
        : Promise.resolve({ docs: [] }),
    ]);

    const docMap = new Map();
    for (const snap of [...ownedSnap.docs, ...sharedEmailSnap.docs]) {
      if (!docMap.has(snap.id)) {
        const data = snap.data();
        const role = resolveUserRole(data, user);
        if (role) {
          docMap.set(snap.id, serializeDocument(snap.id, data, role));
        }
      }
    }

    let results = Array.from(docMap.values());

    const includeTrashed = query.trashed === 'true';
    if (query.trashed === 'only') {
      results = results.filter((d) => d.isTrashed);
    } else if (!includeTrashed) {
      results = results.filter((d) => !d.isTrashed);
    }

    if (query.favorite === 'true') {
      results = results.filter((d) => d.isFavorite);
    }

    if (query.scope === 'mine') {
      results = results.filter((d) => d.ownerId === user.uid);
    } else if (query.scope === 'shared') {
      results = results.filter((d) => d.ownerId !== user.uid);
    }

    if (query.folderId) {
      results = results.filter((d) => d.folderId === query.folderId);
    }

    if (query.search) {
      const term = String(query.search).trim().toLowerCase();
      results = results.filter((d) => {
        const titleMatch = d.title.toLowerCase().includes(term);
        const contentText = Array.isArray(d.content?.blocks)
          ? d.content.blocks.map((b) => b.text || '').join(' ').toLowerCase()
          : '';
        return titleMatch || contentText.includes(term);
      });
    }

    results.sort((a, b) => {
      const timeA = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
      const timeB = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
      return timeB - timeA;
    });

    return results;
  }

  async function getDocumentById(docId, user) {
    const { data } = await getRawDocument(docId);
    const role = resolveUserRole(data, user);
    if (!role) {
      throw createHttpError(
        403,
        'You do not have permission to access this document',
        'PERMISSION_DENIED'
      );
    }
    return serializeDocument(docId, data, role);
  }

  async function createDocument(user, payload = {}) {
    const db = getDbFn();
    const now = new Date().toISOString();
    const title = typeof payload.title === 'string' && payload.title.trim()
      ? payload.title.trim().slice(0, 200)
      : 'Untitled Document';

    const docId = payload.id || randomUUID();
    const newDoc = {
      title,
      icon: typeof payload.icon === 'string' ? payload.icon : 'FileText',
      content: payload.content && payload.content.blocks ? payload.content : DEFAULT_DRAFT_CONTENT,
      ownerId: user.uid,
      ownerEmail: (user.email || '').toLowerCase(),
      ownerName: user.name || user.email?.split('@')[0] || 'User',
      workspaceId: payload.workspaceId || `ws_${user.uid}`,
      folderId: payload.folderId || null,
      collaborators: [],
      collaboratorEmails: [],
      editorEmails: [],
      viewerEmails: [],
      linkAccess: LINK_ACCESS.RESTRICTED,
      isFavorite: Boolean(payload.isFavorite),
      isTrashed: false,
      version: 1,
      createdAt: now,
      updatedAt: now,
      lastEditedBy: {
        uid: user.uid,
        name: user.name || user.email || 'User',
        email: (user.email || '').toLowerCase(),
      },
    };

    await db.collection('documents').doc(docId).set(newDoc);

    await logActivity({
      user,
      action: 'document_created',
      documentId: docId,
      documentTitle: newDoc.title,
      workspaceId: newDoc.workspaceId,
    });

    return serializeDocument(docId, newDoc, ROLES.OWNER);
  }

  async function updateDocument(docId, user, updates = {}) {
    const { docRef, data } = await getRawDocument(docId);
    const role = resolveUserRole(data, user);

    if (!role) {
      throw createHttpError(
        403,
        'You do not have permission to access this document',
        'PERMISSION_DENIED'
      );
    }

    const isMetaOnlyFav =
      Object.keys(updates).length === 1 && Object.prototype.hasOwnProperty.call(updates, 'isFavorite');

    if (!canEditRole(role) && !isMetaOnlyFav) {
      throw createHttpError(
        403,
        'Viewers cannot modify this document',
        'PERMISSION_DENIED'
      );
    }

    if (
      (Object.prototype.hasOwnProperty.call(updates, 'isTrashed') ||
        Object.prototype.hasOwnProperty.call(updates, 'folderId')) &&
      role !== ROLES.OWNER &&
      !canEditRole(role)
    ) {
      throw createHttpError(403, 'Insufficient permissions to perform this action', 'PERMISSION_DENIED');
    }

    // Optimistic version conflict check when client supplies expectedVersion
    const currentVersion = typeof data.version === 'number' ? data.version : 1;
    if (
      typeof updates.expectedVersion === 'number' &&
      !updates.force &&
      updates.expectedVersion < currentVersion &&
      (updates.content !== undefined || updates.title !== undefined)
    ) {
      throw createHttpError(
        409,
        'Document has a newer version on the server. Resolve conflict before saving.',
        'VERSION_CONFLICT',
        {
          serverVersion: currentVersion,
          expectedVersion: updates.expectedVersion,
          serverContent: data.content,
          serverTitle: data.title,
        }
      );
    }

    const now = new Date().toISOString();
    const patch = { updatedAt: now };
    let bumpVersion = false;

    if (typeof updates.title === 'string') {
      patch.title = updates.title.trim().slice(0, 200) || 'Untitled Document';
      bumpVersion = true;
    }

    if (updates.content && typeof updates.content === 'object') {
      if (!Array.isArray(updates.content.blocks)) {
        throw createHttpError(400, 'Invalid Draft.js raw content structure', 'VALIDATION_ERROR');
      }
      patch.content = updates.content;
      bumpVersion = true;
    }

    if (typeof updates.icon === 'string') {
      patch.icon = updates.icon;
    }

    if (Object.prototype.hasOwnProperty.call(updates, 'folderId')) {
      patch.folderId = updates.folderId || null;
    }

    if (typeof updates.isFavorite === 'boolean') {
      patch.isFavorite = updates.isFavorite;
    }

    if (typeof updates.isTrashed === 'boolean') {
      if (role !== ROLES.OWNER) {
        throw createHttpError(403, 'Only document owners can trash or restore documents', 'PERMISSION_DENIED');
      }
      patch.isTrashed = updates.isTrashed;
    }

    if (bumpVersion) {
      patch.version = currentVersion + 1;
      patch.lastEditedBy = {
        uid: user.uid,
        name: user.name || user.email || 'User',
        email: (user.email || '').toLowerCase(),
      };
    }

    await docRef.update(patch);

    if (updates.isTrashed === true) {
      await logActivity({
        user,
        action: 'document_deleted',
        documentId: docId,
        documentTitle: patch.title || data.title,
        workspaceId: data.workspaceId,
      });
    } else if (updates.isTrashed === false && data.isTrashed === true) {
      await logActivity({
        user,
        action: 'document_restored',
        documentId: docId,
        documentTitle: patch.title || data.title,
        workspaceId: data.workspaceId,
      });
    } else if (bumpVersion && !updates.skipActivityLog) {
      await logActivity({
        user,
        action: 'document_edited',
        documentId: docId,
        documentTitle: patch.title || data.title,
        workspaceId: data.workspaceId,
      });
    }

    const updated = { ...data, ...patch };
    return serializeDocument(docId, updated, role);
  }

  async function deleteDocument(docId, user, permanent = false) {
    const { docRef, data } = await getRawDocument(docId);
    const role = resolveUserRole(data, user);

    if (role !== ROLES.OWNER) {
      throw createHttpError(
        403,
        'Only the document owner can delete this document',
        'PERMISSION_DENIED'
      );
    }

    if (permanent) {
      await docRef.delete();
      await logActivity({
        user,
        action: 'document_permanently_deleted',
        documentId: docId,
        documentTitle: data.title,
        workspaceId: data.workspaceId,
      });
      return { id: docId, deleted: true, permanent: true };
    }

    const now = new Date().toISOString();
    await docRef.update({ isTrashed: true, updatedAt: now });
    await logActivity({
      user,
      action: 'document_deleted',
      documentId: docId,
      documentTitle: data.title,
      workspaceId: data.workspaceId,
    });
    return serializeDocument(docId, { ...data, isTrashed: true, updatedAt: now }, role);
  }

  async function duplicateDocument(docId, user) {
    const { data } = await getRawDocument(docId);
    const role = resolveUserRole(data, user);
    if (!role) {
      throw createHttpError(
        403,
        'You do not have permission to duplicate this document',
        'PERMISSION_DENIED'
      );
    }

    return createDocument(user, {
      title: `${data.title || 'Untitled Document'} (Copy)`,
      icon: data.icon,
      content: data.content,
      folderId: data.ownerId === user.uid ? data.folderId : null,
      workspaceId: data.ownerId === user.uid ? data.workspaceId : `ws_${user.uid}`,
    });
  }

  async function updateSharing(docId, user, sharingPayload = {}) {
    const { docRef, data } = await getRawDocument(docId);
    const role = resolveUserRole(data, user);

    if (role !== ROLES.OWNER) {
      throw createHttpError(
        403,
        'Only the document owner can manage sharing and permissions',
        'PERMISSION_DENIED'
      );
    }

    const now = new Date().toISOString();
    let collaborators = Array.isArray(data.collaborators) ? [...data.collaborators] : [];
    let linkAccess = data.linkAccess || LINK_ACCESS.RESTRICTED;

    if (sharingPayload.linkAccess) {
      const validModes = Object.values(LINK_ACCESS);
      if (!validModes.includes(sharingPayload.linkAccess)) {
        throw createHttpError(400, 'Invalid linkAccess mode', 'VALIDATION_ERROR');
      }
      linkAccess = sharingPayload.linkAccess;
    }

    let invitedEmail = null;

    // Add or update collaborator by email
    if (sharingPayload.inviteEmail) {
      const email = String(sharingPayload.inviteEmail).trim().toLowerCase();
      if (!email || !email.includes('@')) {
        throw createHttpError(400, 'Valid collaborator email is required', 'VALIDATION_ERROR');
      }
      if (email === (data.ownerEmail || '').toLowerCase()) {
        throw createHttpError(400, 'Owner already has full control over this document', 'VALIDATION_ERROR');
      }
      const assignedRole =
        sharingPayload.role === ROLES.EDITOR ? ROLES.EDITOR : ROLES.VIEWER;

      // Attempt to resolve user profile from Firestore users collection if present
      let resolvedUid = sharingPayload.uid || null;
      let resolvedName = email.split('@')[0];
      let resolvedAvatar = '';
      try {
        const db = getDbFn();
        const userQuery = await db.collection('users').where('email', '==', email).limit(1).get();
        if (!userQuery.empty) {
          const uDoc = userQuery.docs[0];
          const uData = uDoc.data();
          resolvedUid = uDoc.id;
          resolvedName = uData.displayName || uData.name || resolvedName;
          resolvedAvatar = uData.photoURL || '';
        }
      } catch {
        // Proceed with email-only invite if profile lookup fails
      }

      const existingIdx = collaborators.findIndex((c) => c.email.toLowerCase() === email);
      const entry = {
        uid: resolvedUid,
        email,
        name: resolvedName,
        avatar: resolvedAvatar,
        role: assignedRole,
        invitedAt: now,
      };
      if (existingIdx >= 0) {
        collaborators[existingIdx] = { ...collaborators[existingIdx], ...entry };
      } else {
        collaborators.push(entry);
        invitedEmail = email;
      }
    }

    // Update role of existing collaborator
    if (sharingPayload.updateEmail && sharingPayload.role) {
      const targetEmail = String(sharingPayload.updateEmail).trim().toLowerCase();
      if (![ROLES.EDITOR, ROLES.VIEWER].includes(sharingPayload.role)) {
        throw createHttpError(400, 'Role must be EDITOR or VIEWER', 'VALIDATION_ERROR');
      }
      collaborators = collaborators.map((c) =>
        c.email.toLowerCase() === targetEmail ? { ...c, role: sharingPayload.role } : c
      );
    }

    // Remove collaborator
    if (sharingPayload.removeEmail) {
      const removeEmail = String(sharingPayload.removeEmail).trim().toLowerCase();
      collaborators = collaborators.filter((c) => c.email.toLowerCase() !== removeEmail);
    }

    // Replace full collaborator list if explicitly passed
    if (Array.isArray(sharingPayload.collaborators)) {
      collaborators = sharingPayload.collaborators
        .filter((c) => c && c.email && c.email.toLowerCase() !== (data.ownerEmail || '').toLowerCase())
        .map((c) => ({
          uid: c.uid || null,
          email: c.email.trim().toLowerCase(),
          name: c.name || c.email.split('@')[0],
          avatar: c.avatar || '',
          role: c.role === ROLES.EDITOR ? ROLES.EDITOR : ROLES.VIEWER,
          invitedAt: c.invitedAt || now,
        }));
    }

    const collaboratorEmails = collaborators.map((c) => c.email.toLowerCase());
    const editorEmails = collaborators
      .filter((c) => c.role === ROLES.EDITOR)
      .map((c) => c.email.toLowerCase());
    const viewerEmails = collaborators
      .filter((c) => c.role === ROLES.VIEWER)
      .map((c) => c.email.toLowerCase());

    await docRef.update({
      collaborators,
      collaboratorEmails,
      editorEmails,
      viewerEmails,
      linkAccess,
      updatedAt: now,
    });

    await logActivity({
      user,
      action: invitedEmail ? 'collaborator_invited' : 'document_shared',
      documentId: docId,
      documentTitle: data.title,
      workspaceId: data.workspaceId,
      details: invitedEmail ? `Invited ${invitedEmail}` : `Link access: ${linkAccess}`,
    });

    return serializeDocument(
      docId,
      {
        ...data,
        collaborators,
        collaboratorEmails,
        editorEmails,
        viewerEmails,
        linkAccess,
        updatedAt: now,
      },
      ROLES.OWNER
    );
  }

  return {
    listDocuments,
    getDocumentById,
    createDocument,
    updateDocument,
    deleteDocument,
    duplicateDocument,
    updateSharing,
    logActivity,
  };
}
