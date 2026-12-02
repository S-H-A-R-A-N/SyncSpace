import { Router } from 'express';

export function createCollaborationRoutes(collaborationController, requireAuth) {
  const router = Router();

  router.use(requireAuth);

  router.get('/rooms', collaborationController.listRooms);
  router.get('/:id/presence', collaborationController.getRoomPresence);
  router.put('/:id/share', collaborationController.shareDocument);

  return router;
}
