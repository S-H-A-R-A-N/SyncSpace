export function createDocumentController(documentService, collaborationManager = null) {
  async function listDocuments(req, res, next) {
    try {
      const docs = await documentService.listDocuments(req.user, req.query);
      res.json({ documents: docs, count: docs.length });
    } catch (err) {
      next(err);
    }
  }

  async function createDocument(req, res, next) {
    try {
      const doc = await documentService.createDocument(req.user, req.body || {});
      res.status(201).json({ document: doc });
    } catch (err) {
      next(err);
    }
  }

  async function getDocument(req, res, next) {
    try {
      const doc = await documentService.getDocumentById(req.params.id, req.user);
      // If there is live in-memory room state that hasn't flushed yet, merge latest content/version
      if (collaborationManager) {
        const liveState = collaborationManager.getLiveDocumentState(req.params.id);
        if (liveState && liveState.version >= doc.version) {
          doc.content = liveState.content;
          doc.title = liveState.title;
          doc.version = liveState.version;
        }
      }
      res.json({ document: doc });
    } catch (err) {
      next(err);
    }
  }

  async function updateDocument(req, res, next) {
    try {
      const doc = await documentService.updateDocument(
        req.params.id,
        req.user,
        req.body || {}
      );
      if (collaborationManager) {
        collaborationManager.syncDocumentMetadata(req.params.id, doc);
      }
      res.json({ document: doc });
    } catch (err) {
      next(err);
    }
  }

  async function deleteDocument(req, res, next) {
    try {
      const permanent = req.query.permanent === 'true';
      const result = await documentService.deleteDocument(req.params.id, req.user, permanent);
      if (permanent && collaborationManager) {
        collaborationManager.closeRoom(req.params.id, 'Document was permanently deleted');
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async function duplicateDocument(req, res, next) {
    try {
      const doc = await documentService.duplicateDocument(req.params.id, req.user);
      res.status(201).json({ document: doc });
    } catch (err) {
      next(err);
    }
  }

  async function restoreDocument(req, res, next) {
    try {
      const doc = await documentService.updateDocument(req.params.id, req.user, {
        isTrashed: false,
      });
      res.json({ document: doc });
    } catch (err) {
      next(err);
    }
  }

  return {
    listDocuments,
    createDocument,
    getDocument,
    updateDocument,
    deleteDocument,
    duplicateDocument,
    restoreDocument,
  };
}
