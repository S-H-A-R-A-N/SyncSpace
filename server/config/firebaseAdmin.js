import admin from 'firebase-admin';

let initialized = false;
let configured = false;
let initError = null;

/**
 * Normalizes private keys passed via environment variables where newlines
 * are often escaped as literal "\n".
 */
function normalizePrivateKey(rawKey) {
  if (!rawKey) return undefined;
  return rawKey.replace(/\\n/g, '\n');
}

export function initializeFirebaseAdmin() {
  if (initialized) {
    return { configured, error: initError };
  }
  initialized = true;

  try {
    if (admin.apps.length > 0) {
      configured = true;
      return { configured: true, error: null };
    }

    const projectId = process.env.FIREBASE_PROJECT_ID;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    const privateKey = normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY);
    const usingEmulator = Boolean(
      process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST
    );

    if (projectId && clientEmail && privateKey) {
      admin.initializeApp({
        credential: admin.credential.cert({
          projectId,
          clientEmail,
          privateKey,
        }),
        projectId,
      });
      configured = true;
    } else if (usingEmulator && projectId) {
      admin.initializeApp({ projectId });
      configured = true;
    } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      admin.initializeApp({
        credential: admin.credential.applicationDefault(),
      });
      configured = true;
    } else {
      configured = false;
      initError =
        'Firebase Admin SDK credentials are not configured. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY in server/.env.';
      console.warn(`[SyncSpace] ${initError}`);
    }
  } catch (err) {
    configured = false;
    initError = err.message;
    console.error('[SyncSpace] Failed to initialize Firebase Admin SDK:', err);
  }

  return { configured, error: initError };
}

export function isFirebaseConfigured() {
  if (!initialized) {
    initializeFirebaseAdmin();
  }
  return configured;
}

export function getFirebaseInitError() {
  if (!initialized) {
    initializeFirebaseAdmin();
  }
  return initError;
}

export function getDb() {
  if (!isFirebaseConfigured()) {
    const err = new Error(initError || 'Firebase Admin SDK is not configured.');
    err.statusCode = 503;
    throw err;
  }
  return admin.firestore();
}

export function getAuth() {
  if (!isFirebaseConfigured()) {
    const err = new Error(initError || 'Firebase Admin SDK is not configured.');
    err.statusCode = 503;
    throw err;
  }
  return admin.auth();
}

export async function verifyFirebaseIdToken(idToken) {
  const auth = getAuth();
  const decoded = await auth.verifyIdToken(idToken);
  return {
    uid: decoded.uid,
    email: (decoded.email || '').toLowerCase(),
    name: decoded.name || decoded.email?.split('@')[0] || 'User',
    picture: decoded.picture || '',
  };
}

export { admin };
