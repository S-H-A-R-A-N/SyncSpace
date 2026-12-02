import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { io as ioClient } from 'socket.io-client';
import { createSyncSpaceServer } from '../app.js';

/**
 * Minimal Firestore-compatible in-memory adapter for automated integration testing
 * of Express controllers, permissions, and Socket.IO real-time synchronization.
 */
function createInMemoryFirestore() {
  const collections = new Map();

  function getColMap(name) {
    if (!collections.has(name)) collections.set(name, new Map());
    return collections.get(name);
  }

  function makeSnap(id, data) {
    return {
      id,
      exists: data !== undefined,
      data: () => (data ? structuredClone(data) : undefined),
    };
  }

  function makeQuery(colName, filters = [], limitVal = null) {
    return {
      where(field, op, value) {
        return makeQuery(colName, [...filters, { field, op, value }], limitVal);
      },
      limit(n) {
        return makeQuery(colName, filters, n);
      },
      async get() {
        const col = getColMap(colName);
        let docs = [];
        for (const [id, raw] of col.entries()) {
          const matches = filters.every(({ field, op, value }) => {
            const actual = raw[field];
            if (op === '==') return actual === value;
            if (op === 'array-contains') {
              return Array.isArray(actual) && actual.includes(value);
            }
            return false;
          });
          if (matches) docs.push(makeSnap(id, raw));
        }
        if (typeof limitVal === 'number') {
          docs = docs.slice(0, limitVal);
        }
        return {
          empty: docs.length === 0,
          docs,
        };
      },
    };
  }

  return {
    collection(name) {
      const col = getColMap(name);
      return {
        doc(id) {
          return {
            async get() {
              return makeSnap(id, col.get(id));
            },
            async set(data) {
              col.set(id, structuredClone(data));
            },
            async update(patch) {
              const existing = col.get(id);
              if (!existing) throw new Error(`Document ${id} does not exist`);
              col.set(id, { ...existing, ...structuredClone(patch) });
            },
            async delete() {
              col.delete(id);
            },
          };
        },
        async add(data) {
          const id = randomUUID();
          col.set(id, structuredClone(data));
          return { id };
        },
        where(field, op, value) {
          return makeQuery(name, [{ field, op, value }]);
        },
      };
    },
  };
}

const TEST_USERS = {
  'token-alice': { uid: 'uid-alice', email: 'alice@syncspace.test', name: 'Alice Owner', picture: '' },
  'token-bob': { uid: 'uid-bob', email: 'bob@syncspace.test', name: 'Bob Editor', picture: '' },
  'token-carol': { uid: 'uid-carol', email: 'carol@syncspace.test', name: 'Carol Viewer', picture: '' },
  'token-eve': { uid: 'uid-eve', email: 'eve@syncspace.test', name: 'Eve Outsider', picture: '' },
};

async function verifyTestToken(token) {
  const user = TEST_USERS[token];
  if (!user) throw new Error('Invalid test token');
  return user;
}

function waitForEvent(socket, eventName, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for socket event "${eventName}"`));
    }, timeoutMs);
    socket.once(eventName, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

test('SyncSpace Backend API, Permissions, and Real-Time Socket.IO Collaboration', async (t) => {
  const db = createInMemoryFirestore();
  const { httpServer, collaborationManager } = createSyncSpaceServer({
    getDb: () => db,
    verifyToken: verifyTestToken,
    clientOrigin: '*',
    persistDebounceMs: 120,
  });

  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = httpServer.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  t.after(async () => {
    await collaborationManager.shutdown();
    await new Promise((resolve) => httpServer.close(resolve));
  });

  async function api(path, { method = 'GET', token, body } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    return { status: res.status, data };
  }

  // 1. Health check & unauthenticated rejection
  const health = await api('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'ok');

  const unauth = await api('/api/documents');
  assert.equal(unauth.status, 401);

  // 2. Create document as Alice
  const created = await api('/api/documents', {
    method: 'POST',
    token: 'token-alice',
    body: { title: 'Q4 Architecture Spec' },
  });
  assert.equal(created.status, 201);
  const docId = created.data.document.id;
  assert.equal(created.data.document.title, 'Q4 Architecture Spec');
  assert.equal(created.data.document.version, 1);

  // 3. Unauthorized user Eve cannot read or join document
  const eveRead = await api(`/api/documents/${docId}`, { token: 'token-eve' });
  assert.equal(eveRead.status, 403);

  // 4. Owner Alice shares with Bob (EDITOR) and Carol (VIEWER)
  const shareBob = await api(`/api/collaboration/${docId}/share`, {
    method: 'PUT',
    token: 'token-alice',
    body: { inviteEmail: 'bob@syncspace.test', role: 'EDITOR' },
  });
  assert.equal(shareBob.status, 200);
  assert.equal(shareBob.data.document.collaborators.length, 1);

  const shareCarol = await api(`/api/collaboration/${docId}/share`, {
    method: 'PUT',
    token: 'token-alice',
    body: { inviteEmail: 'carol@syncspace.test', role: 'VIEWER' },
  });
  assert.equal(shareCarol.status, 200);
  assert.equal(shareCarol.data.document.collaborators.length, 2);

  // 5. Viewer Carol can read, cannot PATCH or manage sharing
  const carolRead = await api(`/api/documents/${docId}`, { token: 'token-carol' });
  assert.equal(carolRead.status, 200);
  assert.equal(carolRead.data.document.userRole, 'VIEWER');

  const carolWrite = await api(`/api/documents/${docId}`, {
    method: 'PATCH',
    token: 'token-carol',
    body: { title: 'Hacked Title' },
  });
  assert.equal(carolWrite.status, 403);

  const bobShareAttempt = await api(`/api/collaboration/${docId}/share`, {
    method: 'PUT',
    token: 'token-bob',
    body: { linkAccess: 'anyone_edit' },
  });
  assert.equal(bobShareAttempt.status, 403);

  // 6. Unauthenticated Socket.IO connection is rejected
  const badSocket = ioClient(baseUrl, { transports: ['websocket'], reconnection: false });
  const badErr = await waitForEvent(badSocket, 'connect_error');
  assert.match(badErr.message, /Authentication required/i);
  badSocket.close();

  // 7. Unauthorized Eve cannot join restricted Socket.IO room
  const eveSocket = ioClient(baseUrl, {
    auth: { token: 'token-eve' },
    transports: ['websocket'],
    reconnection: false,
  });
  await waitForEvent(eveSocket, 'connect');
  const eveJoinAck = await new Promise((resolve) =>
    eveSocket.emit('join-document', { documentId: docId }, resolve)
  );
  assert.equal(eveJoinAck.ok, false);
  assert.equal(eveJoinAck.code, 'PERMISSION_DENIED');
  eveSocket.close();

  // 8. Two separate authenticated browser sessions (Alice & Bob) collaborate in real time
  const aliceSocket = ioClient(baseUrl, {
    auth: { token: 'token-alice' },
    transports: ['websocket'],
    reconnection: false,
  });
  const bobSocket = ioClient(baseUrl, {
    auth: { token: 'token-bob' },
    transports: ['websocket'],
    reconnection: false,
  });

  await Promise.all([waitForEvent(aliceSocket, 'connect'), waitForEvent(bobSocket, 'connect')]);

  const aliceJoin = await new Promise((resolve) =>
    aliceSocket.emit('join-document', { documentId: docId }, resolve)
  );
  assert.equal(aliceJoin.ok, true);
  assert.equal(aliceJoin.role, 'OWNER');

  const userJoinedPromise = waitForEvent(aliceSocket, 'user-joined');
  const bobJoin = await new Promise((resolve) =>
    bobSocket.emit('join-document', { documentId: docId }, resolve)
  );
  assert.equal(bobJoin.ok, true);
  assert.equal(bobJoin.role, 'EDITOR');
  assert.equal(bobJoin.participants.length, 2);

  const joinedEvent = await userJoinedPromise;
  assert.equal(joinedEvent.user.email, 'bob@syncspace.test');

  // Alice edits Draft.js raw content -> Bob receives live update without refreshing
  const formattedRawContent = {
    blocks: [
      {
        key: 'h1',
        text: 'SyncSpace Live Collaboration',
        type: 'header-one',
        depth: 0,
        inlineStyleRanges: [{ offset: 0, length: 9, style: 'BOLD' }],
        entityRanges: [],
        data: { textAlign: 'left' },
      },
    ],
    entityMap: {},
  };

  const bobUpdatePromise = waitForEvent(bobSocket, 'receive-document-update');
  const persistedPromise = waitForEvent(aliceSocket, 'document-persisted');

  const aliceUpdateAck = await new Promise((resolve) =>
    aliceSocket.emit(
      'document-update',
      {
        documentId: docId,
        content: formattedRawContent,
        title: 'Q4 Architecture Spec v2',
        baseVersion: 1,
        clientMutationId: 'mut-1',
      },
      resolve
    )
  );

  assert.equal(aliceUpdateAck.ok, true);
  assert.equal(aliceUpdateAck.version, 2);

  const bobReceived = await bobUpdatePromise;
  assert.equal(bobReceived.version, 2);
  assert.equal(bobReceived.title, 'Q4 Architecture Spec v2');
  assert.equal(bobReceived.content.blocks[0].type, 'header-one');
  assert.equal(bobReceived.content.blocks[0].inlineStyleRanges[0].style, 'BOLD');

  // 9. Conflict detection: Bob sends update with stale baseVersion: 1
  const conflictEventPromise = waitForEvent(bobSocket, 'document-conflict');
  const staleAck = await new Promise((resolve) =>
    bobSocket.emit(
      'document-update',
      {
        documentId: docId,
        content: { blocks: [{ key: 'stale', text: 'Stale overwrite', type: 'unstyled', depth: 0, inlineStyleRanges: [], entityRanges: [], data: {} }], entityMap: {} },
        baseVersion: 1,
      },
      resolve
    )
  );
  assert.equal(staleAck.ok, false);
  assert.equal(staleAck.conflict, true);
  assert.equal(staleAck.serverVersion, 2);
  const conflictEvent = await conflictEventPromise;
  assert.equal(conflictEvent.serverVersion, 2);

  // 10. Verify debounced Firestore persistence flushed the latest valid content
  await persistedPromise;
  const fetchedAfterPersist = await api(`/api/documents/${docId}`, { token: 'token-bob' });
  assert.equal(fetchedAfterPersist.status, 200);
  assert.equal(
    fetchedAfterPersist.data.document.content.blocks[0].text,
    'SyncSpace Live Collaboration'
  );

  // 11. Viewer Carol joins room and attempts Socket.IO edit -> blocked
  const carolSocket = ioClient(baseUrl, {
    auth: { token: 'token-carol' },
    transports: ['websocket'],
    reconnection: false,
  });
  await waitForEvent(carolSocket, 'connect');
  const carolJoin = await new Promise((resolve) =>
    carolSocket.emit('join-document', { documentId: docId }, resolve)
  );
  assert.equal(carolJoin.ok, true);
  assert.equal(carolJoin.role, 'VIEWER');

  const carolEditAck = await new Promise((resolve) =>
    carolSocket.emit(
      'document-update',
      { documentId: docId, title: 'Viewer Edit', baseVersion: carolJoin.version },
      resolve
    )
  );
  assert.equal(carolEditAck.ok, false);
  assert.equal(carolEditAck.code, 'FORBIDDEN');

  // 12. Disconnect & Reconnect synchronization
  const bobLeftPromise = waitForEvent(aliceSocket, 'user-left');
  bobSocket.disconnect();
  const leftEvt = await bobLeftPromise;
  assert.equal(leftEvt.user.email, 'bob@syncspace.test');

  bobSocket.connect();
  await waitForEvent(bobSocket, 'connect');
  const bobRejoin = await new Promise((resolve) =>
    bobSocket.emit('join-document', { documentId: docId }, resolve)
  );
  assert.equal(bobRejoin.ok, true);
  assert.equal(bobRejoin.title, 'Q4 Architecture Spec v2');

  aliceSocket.close();
  bobSocket.close();
  carolSocket.close();

  // 13. Duplicate, Favorite, Trash, Restore, Permanent Delete
  const dupRes = await api(`/api/documents/${docId}/duplicate`, {
    method: 'POST',
    token: 'token-alice',
  });
  assert.equal(dupRes.status, 201);
  assert.match(dupRes.data.document.title, /\(Copy\)$/);

  const favRes = await api(`/api/documents/${docId}`, {
    method: 'PATCH',
    token: 'token-alice',
    body: { isFavorite: true },
  });
  assert.equal(favRes.status, 200);
  assert.equal(favRes.data.document.isFavorite, true);

  const trashRes = await api(`/api/documents/${docId}`, {
    method: 'DELETE',
    token: 'token-alice',
  });
  assert.equal(trashRes.status, 200);
  assert.equal(trashRes.data.isTrashed, true);

  const restoreRes = await api(`/api/documents/${docId}/restore`, {
    method: 'POST',
    token: 'token-alice',
  });
  assert.equal(restoreRes.status, 200);
  assert.equal(restoreRes.data.document.isTrashed, false);

  const permDelRes = await api(`/api/documents/${docId}?permanent=true`, {
    method: 'DELETE',
    token: 'token-alice',
  });
  assert.equal(permDelRes.status, 200);
  assert.equal(permDelRes.data.permanent, true);

  const afterDel = await api(`/api/documents/${docId}`, { token: 'token-alice' });
  assert.equal(afterDel.status, 404);
});
