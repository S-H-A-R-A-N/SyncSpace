import { Router } from 'express';

export function createDocumentRoutes(documentController, requireAuth) {
  const router = Router();

  router.use(requireAuth);

  router.get('/', documentController.listDocuments);
  router.post('/', documentController.createDocument);
  router.get('/:id', documentController.getDocument);
  router.patch('/:id', documentController.updateDocument);
  router.delete('/:id', documentController.deleteDocument);
  router.post('/:id/duplicate', documentController.duplicateDocument);
  router.post('/:id/restore', documentController.restoreDocument);

  return router;
}
