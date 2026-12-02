import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

const SOCKET_URL = (
  import.meta.env.VITE_SOCKET_URL ||
  import.meta.env.VITE_API_URL ||
  'http://localhost:5000'
).replace(/\/$/, '');

export function useCollaboration({
  documentId,
  enabled,
  getIdToken,
  onRemoteUpdate,
  onSyncState,
  onRoleUpdated,
  onConflict,
  onError,
}) {
  const socketRef = useRef(null);
  const [connectionStatus, setConnectionStatus] = useState('connecting'); // connecting | connected | reconnecting | offline | error
  const [participants, setParticipants] = useState([]);
  const [typingUsers, setTypingUsers] = useState({});
  const [lastPersistedAt, setLastPersistedAt] = useState(null);

  // Keep latest callbacks in refs to avoid reconnecting socket on every render
  const callbacksRef = useRef({
    onRemoteUpdate,
    onSyncState,
    onRoleUpdated,
    onConflict,
    onError,
  });

  useEffect(() => {
    callbacksRef.current = {
      onRemoteUpdate,
      onSyncState,
      onRoleUpdated,
      onConflict,
      onError,
    };
  }, [onRemoteUpdate, onSyncState, onRoleUpdated, onConflict, onError]);

  useEffect(() => {
    if (!enabled || !documentId) return undefined;

    let active = true;
    let socket = null;

    async function connectSocket() {
      const token = await getIdToken?.();
      if (!active || !token) return;

      socket = io(SOCKET_URL, {
        auth: { token },
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
      });

      socketRef.current = socket;

      const joinRoom = () => {
        socket.emit('join-document', { documentId }, (ack) => {
          if (!active || !ack) return;
          if (ack.ok) {
            setParticipants(ack.participants || []);
            callbacksRef.current.onSyncState?.(ack);
          } else {
            callbacksRef.current.onError?.(ack);
          }
        });
      };

      socket.on('connect', () => {
        if (!active) return;
        setConnectionStatus('connected');
        joinRoom();
      });

      socket.io.on('reconnect_attempt', async () => {
        if (!active) return;
        setConnectionStatus('reconnecting');
        const freshToken = await getIdToken?.(true);
        if (freshToken && socket) {
          socket.auth = { token: freshToken };
        }
      });

      socket.on('disconnect', () => {
        if (!active) return;
        setConnectionStatus(navigator.onLine ? 'reconnecting' : 'offline');
      });

      socket.on('connect_error', (err) => {
        if (!active) return;
        setConnectionStatus(navigator.onLine ? 'error' : 'offline');
        callbacksRef.current.onError?.({
          code: 'SOCKET_CONNECT_ERROR',
          message: err.message,
        });
      });

      socket.on('presence-update', (payload) => {
        if (!active || payload?.documentId !== documentId) return;
        setParticipants(payload.participants || []);
      });

      socket.on('user-joined', (payload) => {
        if (!active || payload?.documentId !== documentId) return;
        if (payload.participants) setParticipants(payload.participants);
      });

      socket.on('user-left', (payload) => {
        if (!active || payload?.documentId !== documentId) return;
        if (payload.participants) setParticipants(payload.participants);
        if (payload.user?.uid) {
          setTypingUsers((prev) => {
            const copy = { ...prev };
            delete copy[payload.user.uid];
            return copy;
          });
        }
      });

      socket.on('receive-document-update', (payload) => {
        if (!active || payload?.documentId !== documentId) return;
        callbacksRef.current.onRemoteUpdate?.(payload);
      });

      socket.on('editing-status', (payload) => {
        if (!active || payload?.documentId !== documentId) return;
        setTypingUsers((prev) => {
          const next = { ...prev };
          if (payload.isEditing) {
            next[payload.uid] = { name: payload.name, lastActive: payload.lastActive };
          } else {
            delete next[payload.uid];
          }
          return next;
        });
      });

      socket.on('document-persisted', (payload) => {
        if (!active || payload?.documentId !== documentId) return;
        setLastPersistedAt(payload.persistedAt);
      });

      socket.on('document-conflict', (payload) => {
        if (!active || payload?.documentId !== documentId) return;
        callbacksRef.current.onConflict?.(payload);
      });

      socket.on('role-updated', (payload) => {
        if (!active || payload?.documentId !== documentId) return;
        callbacksRef.current.onRoleUpdated?.(payload.role);
      });

      socket.on('collaboration-error', (payload) => {
        if (!active) return;
        callbacksRef.current.onError?.(payload);
      });
    }

    const handleOnline = () => {
      if (socket && !socket.connected) {
        setConnectionStatus('reconnecting');
        socket.connect();
      }
    };
    const handleOffline = () => setConnectionStatus('offline');

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    connectSocket();

    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (socket) {
        socket.emit('leave-document', { documentId });
        socket.disconnect();
      }
      socketRef.current = null;
    };
  }, [documentId, enabled, getIdToken]);

  const emitDocumentUpdate = useCallback(
    ({ content, title, baseVersion, force = false, clientMutationId }) => {
      return new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket || !socket.connected) {
          resolve({ ok: false, offline: true });
          return;
        }
        socket.emit(
          'document-update',
          { documentId, content, title, baseVersion, force, clientMutationId },
          (ack) => resolve(ack || { ok: true })
        );
      });
    },
    [documentId]
  );

  const emitEditingStatus = useCallback(
    (isEditing) => {
      const socket = socketRef.current;
      if (socket && socket.connected) {
        socket.emit('editing-status', { documentId, isEditing });
      }
    },
    [documentId]
  );

  return {
    connectionStatus,
    participants,
    typingUsers,
    lastPersistedAt,
    emitDocumentUpdate,
    emitEditingStatus,
  };
}
