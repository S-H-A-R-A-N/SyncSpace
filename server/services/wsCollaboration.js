import { Server as SocketIOServer } from 'socket.io';
import { canEditRole, resolveUserRole } from './documentService.js';

const DEFAULT_PERSIST_DEBOUNCE_MS = 1200;

export function createCollaborationManager({
  httpServer,
  corsOrigin = 'http://localhost:5173',
  verifyToken,
  documentService,
  persistDebounceMs = DEFAULT_PERSIST_DEBOUNCE_MS,
}) {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: corsOrigin === '*' ? true : corsOrigin.split(',').map((s) => s.trim()),
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      credentials: true,
    },
    pingInterval: 20000,
    pingTimeout: 20000,
  });

  // documentId -> RoomState
  const rooms = new Map();

  function getRoomKey(documentId) {
    return `doc:${documentId}`;
  }

  function serializeParticipants(room) {
    return Array.from(room.participants.values()).map((p) => ({
      socketId: p.socketId,
      uid: p.uid,
      email: p.email,
      name: p.name,
      avatar: p.avatar,
      role: p.role,
      status: p.status,
      isEditing: p.isEditing,
      lastActive: p.lastActive,
    }));
  }

  async function flushRoomToDatabase(documentId, triggerUser = null) {
    const room = rooms.get(documentId);
    if (!room) return;

    if (room.debounceTimer) {
      clearTimeout(room.debounceTimer);
      room.debounceTimer = null;
    }

    if (!room.dirty) return;

    const actor = triggerUser || room.lastUpdatedBy || { uid: 'system', email: '', name: 'System' };
    const snapshot = {
      content: room.latestContent,
      title: room.latestTitle,
      force: true,
      skipActivityLog: true,
    };

    try {
      room.dirty = false;
      const saved = await documentService.updateDocument(documentId, actor, snapshot);
      room.persistedVersion = saved.version;
      io.to(getRoomKey(documentId)).emit('document-persisted', {
        documentId,
        version: room.version,
        persistedAt: new Date().toISOString(),
      });
    } catch (err) {
      room.dirty = true;
      console.error(`[SyncSpace] Failed to flush document ${documentId}:`, err.message);
      io.to(getRoomKey(documentId)).emit('collaboration-error', {
        documentId,
        code: 'PERSIST_FAILED',
        message: 'Failed to persist real-time changes to database.',
      });
    }
  }

  function scheduleDebouncedPersist(documentId, user) {
    const room = rooms.get(documentId);
    if (!room) return;

    if (room.debounceTimer) {
      clearTimeout(room.debounceTimer);
    }

    room.debounceTimer = setTimeout(() => {
      flushRoomToDatabase(documentId, user);
    }, persistDebounceMs);
  }

  // Authenticate Socket.IO handshake using Firebase ID Token
  io.use(async (socket, next) => {
    try {
      const authToken =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '');

      if (!authToken) {
        return next(new Error('Authentication required: missing token'));
      }

      const user = await verifyToken(authToken);
      socket.data.user = user;
      socket.data.joinedDocuments = new Set();
      return next();
    } catch (err) {
      return next(new Error(err.message || 'Authentication failed'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;

    socket.on('join-document', async (payload, ack) => {
      const documentId = payload?.documentId;
      if (!documentId) {
        const errPayload = { code: 'VALIDATION_ERROR', message: 'documentId is required' };
        socket.emit('collaboration-error', errPayload);
        if (typeof ack === 'function') ack({ ok: false, ...errPayload });
        return;
      }

      try {
        const doc = await documentService.getDocumentById(documentId, user);
        const role = doc.userRole;

        let room = rooms.get(documentId);
        if (!room) {
          room = {
            documentId,
            participants: new Map(),
            latestContent: doc.content,
            latestTitle: doc.title,
            version: doc.version || 1,
            persistedVersion: doc.version || 1,
            lastUpdatedBy: doc.lastEditedBy || null,
            dirty: false,
            debounceTimer: null,
          };
          rooms.set(documentId, room);
        }

        const now = new Date().toISOString();
        const participant = {
          socketId: socket.id,
          uid: user.uid,
          email: user.email,
          name: user.name,
          avatar: user.picture || '',
          role,
          status: 'online',
          isEditing: false,
          lastActive: now,
        };

        room.participants.set(socket.id, participant);
        socket.data.joinedDocuments.add(documentId);
        const roomKey = getRoomKey(documentId);
        await socket.join(roomKey);

        const participants = serializeParticipants(room);

        // Notify peers in room
        socket.to(roomKey).emit('user-joined', {
          documentId,
          user: participant,
          participants,
        });

        io.to(roomKey).emit('presence-update', {
          documentId,
          participants,
        });

        const syncPayload = {
          ok: true,
          documentId,
          title: room.latestTitle,
          content: room.latestContent,
          version: room.version,
          role,
          participants,
          lastUpdatedBy: room.lastUpdatedBy,
        };

        socket.emit('document-sync', syncPayload);
        if (typeof ack === 'function') ack(syncPayload);
      } catch (err) {
        const errPayload = {
          documentId,
          code: err.code || (err.statusCode === 403 ? 'FORBIDDEN' : 'JOIN_FAILED'),
          message: err.message || 'Unable to join document room',
        };
        socket.emit('collaboration-error', errPayload);
        if (typeof ack === 'function') ack({ ok: false, ...errPayload });
      }
    });

    async function handleLeave(documentId) {
      if (!documentId) return;
      const room = rooms.get(documentId);
      const roomKey = getRoomKey(documentId);

      socket.leave(roomKey);
      socket.data.joinedDocuments.delete(documentId);

      if (!room) return;
      const departed = room.participants.get(socket.id);
      room.participants.delete(socket.id);

      const participants = serializeParticipants(room);

      if (departed) {
        socket.to(roomKey).emit('user-left', {
          documentId,
          user: departed,
          participants,
        });
        io.to(roomKey).emit('presence-update', {
          documentId,
          participants,
        });
      }

      if (room.participants.size === 0) {
        await flushRoomToDatabase(documentId, user);
        rooms.delete(documentId);
      }
    }

    socket.on('leave-document', async (payload, ack) => {
      await handleLeave(payload?.documentId);
      if (typeof ack === 'function') ack({ ok: true });
    });

    socket.on('document-update', (payload, ack) => {
      const { documentId, content, title, baseVersion, force, clientMutationId } = payload || {};
      const room = rooms.get(documentId);
      const participant = room?.participants.get(socket.id);

      if (!room || !participant) {
        const errPayload = {
          documentId,
          code: 'NOT_IN_ROOM',
          message: 'Join the document room before sending updates.',
        };
        socket.emit('collaboration-error', errPayload);
        if (typeof ack === 'function') ack({ ok: false, ...errPayload });
        return;
      }

      if (!canEditRole(participant.role)) {
        const errPayload = {
          documentId,
          code: 'FORBIDDEN',
          message: 'Viewers cannot modify document content.',
        };
        socket.emit('collaboration-error', errPayload);
        if (typeof ack === 'function') ack({ ok: false, ...errPayload });
        return;
      }

      // Revision / version conflict detection
      if (typeof baseVersion === 'number' && !force && baseVersion < room.version) {
        const conflictPayload = {
          documentId,
          code: 'VERSION_CONFLICT',
          serverVersion: room.version,
          baseVersion,
          serverContent: room.latestContent,
          serverTitle: room.latestTitle,
          serverUpdatedBy: room.lastUpdatedBy,
        };
        socket.emit('document-conflict', conflictPayload);
        if (typeof ack === 'function') {
          ack({ ok: false, conflict: true, ...conflictPayload });
        }
        return;
      }

      if (content !== undefined) {
        if (!content || !Array.isArray(content.blocks)) {
          const errPayload = {
            documentId,
            code: 'VALIDATION_ERROR',
            message: 'Invalid Draft.js content structure.',
          };
          socket.emit('collaboration-error', errPayload);
          if (typeof ack === 'function') ack({ ok: false, ...errPayload });
          return;
        }
        room.latestContent = content;
      }

      if (typeof title === 'string') {
        room.latestTitle = title.trim().slice(0, 200) || 'Untitled Document';
      }

      const now = new Date().toISOString();
      room.version += 1;
      room.dirty = true;
      room.lastUpdatedBy = {
        uid: user.uid,
        name: user.name,
        email: user.email,
      };
      participant.lastActive = now;

      const broadcastPayload = {
        documentId,
        content: room.latestContent,
        title: room.latestTitle,
        version: room.version,
        updatedBy: room.lastUpdatedBy,
        updatedAt: now,
        clientMutationId: clientMutationId || null,
      };

      socket.to(getRoomKey(documentId)).emit('receive-document-update', broadcastPayload);
      scheduleDebouncedPersist(documentId, user);

      if (typeof ack === 'function') {
        ack({ ok: true, version: room.version, updatedAt: now });
      }
    });

    socket.on('editing-status', (payload) => {
      const { documentId, isEditing } = payload || {};
      const room = rooms.get(documentId);
      const participant = room?.participants.get(socket.id);
      if (!room || !participant) return;

      participant.isEditing = Boolean(isEditing);
      participant.lastActive = new Date().toISOString();

      const participants = serializeParticipants(room);
      const roomKey = getRoomKey(documentId);

      socket.to(roomKey).emit('editing-status', {
        documentId,
        uid: user.uid,
        socketId: socket.id,
        name: user.name,
        isEditing: participant.isEditing,
        lastActive: participant.lastActive,
      });

      io.to(roomKey).emit('presence-update', {
        documentId,
        participants,
      });
    });

    socket.on('presence-update', (payload) => {
      const { documentId, status } = payload || {};
      const room = rooms.get(documentId);
      const participant = room?.participants.get(socket.id);
      if (!room || !participant) return;

      participant.status = status === 'idle' ? 'idle' : 'online';
      participant.lastActive = new Date().toISOString();

      io.to(getRoomKey(documentId)).emit('presence-update', {
        documentId,
        participants: serializeParticipants(room),
      });
    });

    socket.on('disconnect', async () => {
      const joined = Array.from(socket.data.joinedDocuments || []);
      for (const documentId of joined) {
        await handleLeave(documentId);
      }
    });
  });

  function getActiveRoomsSummary() {
    const summary = [];
    for (const [documentId, room] of rooms.entries()) {
      summary.push({
        documentId,
        title: room.latestTitle,
        version: room.version,
        participantCount: room.participants.size,
        participants: serializeParticipants(room),
      });
    }
    return summary;
  }

  function getRoomParticipants(documentId) {
    const room = rooms.get(documentId);
    return room ? serializeParticipants(room) : [];
  }

  function getLiveDocumentState(documentId) {
    const room = rooms.get(documentId);
    if (!room) return null;
    return {
      content: room.latestContent,
      title: room.latestTitle,
      version: room.version,
    };
  }

  function syncDocumentMetadata(documentId, doc) {
    const room = rooms.get(documentId);
    if (!room) return;
    if (doc.version >= room.version) {
      room.latestTitle = doc.title;
      room.latestContent = doc.content;
      room.version = doc.version;
      room.dirty = false;
    }
    io.to(getRoomKey(documentId)).emit('receive-document-update', {
      documentId,
      title: doc.title,
      content: doc.content,
      version: doc.version,
      updatedBy: doc.lastEditedBy || { uid: 'system', name: 'SyncSpace' },
      updatedAt: doc.updatedAt || new Date().toISOString(),
    });
  }

  function broadcastPermissionsUpdate(documentId, doc) {
    const room = rooms.get(documentId);
    if (!room) return;

    const roomKey = getRoomKey(documentId);
    for (const [socketId, participant] of room.participants.entries()) {
      const newRole = resolveUserRole(doc, participant);
      const targetSocket = io.sockets.sockets.get(socketId);

      if (!newRole) {
        if (targetSocket) {
          targetSocket.emit('collaboration-error', {
            documentId,
            code: 'ACCESS_REVOKED',
            message: 'Your access to this document has been revoked.',
          });
          targetSocket.leave(roomKey);
          targetSocket.data.joinedDocuments?.delete(documentId);
        }
        room.participants.delete(socketId);
      } else if (newRole !== participant.role) {
        participant.role = newRole;
        if (targetSocket) {
          targetSocket.emit('role-updated', { documentId, role: newRole });
        }
      }
    }

    io.to(roomKey).emit('presence-update', {
      documentId,
      participants: serializeParticipants(room),
    });
  }

  function closeRoom(documentId, reason = 'Room closed') {
    const room = rooms.get(documentId);
    if (!room) return;
    if (room.debounceTimer) clearTimeout(room.debounceTimer);

    const roomKey = getRoomKey(documentId);
    io.to(roomKey).emit('collaboration-error', {
      documentId,
      code: 'ROOM_CLOSED',
      message: reason,
    });
    io.in(roomKey).socketsLeave(roomKey);
    rooms.delete(documentId);
  }

  async function shutdown() {
    for (const documentId of Array.from(rooms.keys())) {
      await flushRoomToDatabase(documentId);
    }
    await new Promise((resolve) => io.close(resolve));
  }

  return {
    io,
    getActiveRoomsSummary,
    getRoomParticipants,
    getLiveDocumentState,
    syncDocumentMetadata,
    broadcastPermissionsUpdate,
    closeRoom,
    flushRoomToDatabase,
    shutdown,
  };
}
