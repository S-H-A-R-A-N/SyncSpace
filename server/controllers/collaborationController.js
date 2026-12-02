export function createCollaborationController(documentService, collaborationManager) {
  async function listRooms(req, res, next) {
    try {
      const accessibleDocs = await documentService.listDocuments(req.user, { trashed: 'false' });
      const accessibleIds = new Set(accessibleDocs.map((d) => d.id));
      const rooms = collaborationManager
        .getActiveRoomsSummary()
        .filter((room) => accessibleIds.has(room.documentId));

      res.json({ rooms, count: rooms.length });
    } catch (err) {
      next(err);
    }
  }

  async function getRoomPresence(req, res, next) {
    try {
      // Verify access first
      await documentService.getDocumentById(req.params.id, req.user);
      const participants = collaborationManager.getRoomParticipants(req.params.id);
      res.json({ documentId: req.params.id, participants });
    } catch (err) {
      next(err);
    }
  }

  async function shareDocument(req, res, next) {
    try {
      const updatedDoc = await documentService.updateSharing(
        req.params.id,
        req.user,
        req.body || {}
      );
      if (collaborationManager) {
        collaborationManager.broadcastPermissionsUpdate(req.params.id, updatedDoc);
      }
      res.json({ document: updatedDoc });
    } catch (err) {
      next(err);
    }
  }

  return {
    listRooms,
    getRoomPresence,
    shareDocument,
  };
}
