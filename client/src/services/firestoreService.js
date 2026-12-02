import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from '../firebase/config';

function requireDb() {
  if (!isFirebaseConfigured || !db) {
    throw new Error('Firebase Firestore is not configured.');
  }
  return db;
}

export async function upsertUserProfile(user, extra = {}) {
  const firestore = requireDb();
  const userRef = doc(firestore, 'users', user.uid);
  const existing = await getDoc(userRef);
  const now = new Date().toISOString();

  const payload = {
    uid: user.uid,
    email: (user.email || '').toLowerCase(),
    displayName:
      extra.displayName ||
      user.displayName ||
      existing.data()?.displayName ||
      user.email?.split('@')[0] ||
      'User',
    photoURL: extra.photoURL ?? user.photoURL ?? existing.data()?.photoURL ?? '',
    online: true,
    lastActive: now,
    updatedAt: now,
  };

  if (!existing.exists()) {
    payload.createdAt = now;
  }

  await setDoc(userRef, payload, { merge: true });
  return { ...existing.data(), ...payload };
}

export async function setUserOnlineStatus(uid, online) {
  if (!isFirebaseConfigured || !db || !uid) return;
  try {
    const userRef = doc(db, 'users', uid);
    await setDoc(
      userRef,
      {
        online: Boolean(online),
        lastActive: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch {
    // Non-blocking presence update
  }
}

export async function getUserProfile(uid) {
  const firestore = requireDb();
  const snap = await getDoc(doc(firestore, 'users', uid));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

// Folders
export async function listFolders(ownerId) {
  const firestore = requireDb();
  const q = query(collection(firestore, 'folders'), where('ownerId', '==', ownerId));
  const snap = await getDocs(q);
  const folders = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return folders.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
}

export async function createFolder(ownerId, { name, color = '#635BFF' }) {
  const firestore = requireDb();
  const now = new Date().toISOString();
  const payload = {
    name: name.trim(),
    color,
    ownerId,
    createdAt: now,
    updatedAt: now,
  };
  const ref = await addDoc(collection(firestore, 'folders'), payload);
  return { id: ref.id, ...payload };
}

export async function renameFolder(folderId, name) {
  const firestore = requireDb();
  const now = new Date().toISOString();
  await updateDoc(doc(firestore, 'folders', folderId), {
    name: name.trim(),
    updatedAt: now,
  });
}

export async function deleteFolder(folderId) {
  const firestore = requireDb();
  await deleteDoc(doc(firestore, 'folders', folderId));
}

// Workspaces & Team Members
export async function ensureDefaultWorkspace(user) {
  const firestore = requireDb();
  const wsId = `ws_${user.uid}`;
  const wsRef = doc(firestore, 'workspaces', wsId);
  const snap = await getDoc(wsRef);
  const userEmail = (user.email || '').toLowerCase();

  if (!snap.exists()) {
    const now = new Date().toISOString();
    const initialWs = {
      name: `${user.displayName || userEmail.split('@')[0] || 'My'}'s Workspace`,
      ownerId: user.uid,
      ownerEmail: userEmail,
      members: [
        {
          uid: user.uid,
          email: userEmail,
          name: user.displayName || userEmail.split('@')[0] || 'Owner',
          avatar: user.photoURL || '',
          role: 'OWNER',
          joinedAt: now,
        },
      ],
      memberEmails: [userEmail],
      createdAt: now,
      updatedAt: now,
    };
    await setDoc(wsRef, initialWs);
    return { id: wsId, ...initialWs };
  }

  return { id: snap.id, ...snap.data() };
}

export async function listUserWorkspaces(user) {
  const firestore = requireDb();
  const userEmail = (user.email || '').toLowerCase();
  const defaultWs = await ensureDefaultWorkspace(user);

  const memberQ = userEmail
    ? query(
        collection(firestore, 'workspaces'),
        where('memberEmails', 'array-contains', userEmail)
      )
    : null;

  const snap = memberQ ? await getDocs(memberQ) : { docs: [] };
  const map = new Map();
  map.set(defaultWs.id, defaultWs);
  snap.docs.forEach((d) => {
    map.set(d.id, { id: d.id, ...d.data() });
  });

  // Enrich member online status from users collection when available
  const workspaces = Array.from(map.values());
  const allEmails = new Set();
  workspaces.forEach((ws) => {
    (ws.members || []).forEach((m) => {
      if (m.email) allEmails.add(m.email.toLowerCase());
    });
  });

  const userStatusByEmail = new Map();
  if (allEmails.size > 0) {
    try {
      const usersSnap = await getDocs(collection(firestore, 'users'));
      usersSnap.docs.forEach((uDoc) => {
        const uData = uDoc.data();
        if (uData.email) {
          userStatusByEmail.set(uData.email.toLowerCase(), {
            uid: uDoc.id,
            displayName: uData.displayName,
            photoURL: uData.photoURL,
            online: Boolean(uData.online),
            lastActive: uData.lastActive,
          });
        }
      });
    } catch {
      // Skip enrichment if offline
    }
  }

  return workspaces.map((ws) => ({
    ...ws,
    members: (ws.members || []).map((m) => {
      const profile = userStatusByEmail.get((m.email || '').toLowerCase());
      return profile
        ? {
            ...m,
            uid: profile.uid || m.uid,
            name: profile.displayName || m.name,
            avatar: profile.photoURL || m.avatar,
            online: profile.online,
            lastActive: profile.lastActive,
          }
        : { ...m, online: m.uid === user.uid };
    }),
  }));
}

export async function updateWorkspaceName(workspaceId, name) {
  const firestore = requireDb();
  await updateDoc(doc(firestore, 'workspaces', workspaceId), {
    name: name.trim(),
    updatedAt: new Date().toISOString(),
  });
}

export async function inviteWorkspaceMember(workspaceId, { email, role = 'EDITOR' }) {
  const firestore = requireDb();
  const normalizedEmail = email.trim().toLowerCase();
  const wsRef = doc(firestore, 'workspaces', workspaceId);
  const snap = await getDoc(wsRef);
  if (!snap.exists()) throw new Error('Workspace not found');

  const data = snap.data();
  const members = Array.isArray(data.members) ? [...data.members] : [];
  if (members.some((m) => m.email.toLowerCase() === normalizedEmail)) {
    throw new Error('This user is already a member of the workspace.');
  }

  let resolvedProfile = null;
  try {
    const uq = query(collection(firestore, 'users'), where('email', '==', normalizedEmail));
    const uSnap = await getDocs(uq);
    if (!uSnap.empty) {
      resolvedProfile = { uid: uSnap.docs[0].id, ...uSnap.docs[0].data() };
    }
  } catch {
    // Proceed with email invite
  }

  members.push({
    uid: resolvedProfile?.uid || null,
    email: normalizedEmail,
    name: resolvedProfile?.displayName || normalizedEmail.split('@')[0],
    avatar: resolvedProfile?.photoURL || '',
    role,
    joinedAt: new Date().toISOString(),
  });

  const memberEmails = members.map((m) => m.email.toLowerCase());
  await updateDoc(wsRef, {
    members,
    memberEmails,
    updatedAt: new Date().toISOString(),
  });
  return { id: workspaceId, ...data, members, memberEmails };
}

export async function updateWorkspaceMemberRole(workspaceId, email, role) {
  const firestore = requireDb();
  const normalizedEmail = email.trim().toLowerCase();
  const wsRef = doc(firestore, 'workspaces', workspaceId);
  const snap = await getDoc(wsRef);
  if (!snap.exists()) throw new Error('Workspace not found');

  const data = snap.data();
  const members = (data.members || []).map((m) =>
    m.email.toLowerCase() === normalizedEmail && m.role !== 'OWNER' ? { ...m, role } : m
  );

  await updateDoc(wsRef, {
    members,
    updatedAt: new Date().toISOString(),
  });
}

export async function removeWorkspaceMember(workspaceId, email) {
  const firestore = requireDb();
  const normalizedEmail = email.trim().toLowerCase();
  const wsRef = doc(firestore, 'workspaces', workspaceId);
  const snap = await getDoc(wsRef);
  if (!snap.exists()) throw new Error('Workspace not found');

  const data = snap.data();
  const members = (data.members || []).filter(
    (m) => m.email.toLowerCase() !== normalizedEmail || m.role === 'OWNER'
  );
  const memberEmails = members.map((m) => m.email.toLowerCase());

  await updateDoc(wsRef, {
    members,
    memberEmails,
    updatedAt: new Date().toISOString(),
  });
}

// Activities
export async function listActivities(user, limitCount = 40) {
  const firestore = requireDb();
  const wsId = `ws_${user.uid}`;
  const [byUserSnap, byWsSnap] = await Promise.all([
    getDocs(query(collection(firestore, 'activities'), where('userId', '==', user.uid))),
    getDocs(query(collection(firestore, 'activities'), where('workspaceId', '==', wsId))),
  ]);

  const map = new Map();
  [...byUserSnap.docs, ...byWsSnap.docs].forEach((d) => {
    map.set(d.id, { id: d.id, ...d.data() });
  });

  return Array.from(map.values())
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    .slice(0, limitCount);
}
