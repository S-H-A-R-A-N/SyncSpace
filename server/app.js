import http from 'http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import {
  getDb,
  initializeFirebaseAdmin,
  isFirebaseConfigured,
  getFirebaseInitError,
  verifyFirebaseIdToken,
} from './config/firebaseAdmin.js';
import { createDocumentService } from './services/documentService.js';
import { createCollaborationManager } from './services/wsCollaboration.js';
import { createAuthMiddleware } from './middleware/authMiddleware.js';
import { errorHandler, notFoundHandler } from './middleware/errorMiddleware.js';
import { createDocumentController } from './controllers/documentController.js';
import { createCollaborationController } from './controllers/collaborationController.js';
import { createDocumentRoutes } from './routes/documentRoutes.js';
import { createCollaborationRoutes } from './routes/collaborationRoutes.js';

export function createSyncSpaceServer(options = {}) {
  const clientOrigin = options.clientOrigin || process.env.CLIENT_ORIGIN || 'http://localhost:5173';

  if (!options.getDb && !options.verifyToken) {
    initializeFirebaseAdmin();
  }

  const getDbFn = options.getDb || getDb;
  const verifyTokenFn = options.verifyToken || verifyFirebaseIdToken;

  const app = express();
  const httpServer = http.createServer(app);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin: clientOrigin === '*' ? true : clientOrigin.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '5mb' }));

  const documentService = createDocumentService(getDbFn);
  const collaborationManager = createCollaborationManager({
    httpServer,
    corsOrigin: clientOrigin,
    verifyToken: verifyTokenFn,
    documentService,
    persistDebounceMs: options.persistDebounceMs,
  });

  const requireAuth = createAuthMiddleware(verifyTokenFn);
  const documentController = createDocumentController(documentService, collaborationManager);
  const collaborationController = createCollaborationController(
    documentService,
    collaborationManager
  );

  app.get('/api/health', (_req, res) => {
    const firebaseReady = options.getDb ? true : isFirebaseConfigured();
    res.json({
      status: 'ok',
      service: 'SyncSpace API',
      firebaseConfigured: firebaseReady,
      firebaseMessage: firebaseReady ? 'Connected' : getFirebaseInitError(),
      activeRooms: collaborationManager.getActiveRoomsSummary().length,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/documents', createDocumentRoutes(documentController, requireAuth));
  app.use('/api/collaboration', createCollaborationRoutes(collaborationController, requireAuth));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return {
    app,
    httpServer,
    collaborationManager,
    documentService,
  };
}
