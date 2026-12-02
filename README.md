# SyncSpace – Your Ideas, Together.

SyncSpace is a real-time collaborative workspace inspired by Notion and Linear. Built with React, Draft.js, Express, Socket.IO, Firebase Authentication, and Cloud Firestore, it enables teams to create, organize, share, and co-edit rich-text documents simultaneously with live presence, role-based access control, and version conflict protection.

---

## Features

- **Authentication & Security (Firebase Auth)**
  - Email/password registration and sign-in with validation and friendly error handling
  - Google Sign-In via OAuth popup
  - Password reset email flow and "Remember me" session persistence (`local` vs `session`)
  - Protected routes and Firebase ID token verification on every REST endpoint and Socket.IO handshake
- **Workspace Dashboard & Organization**
  - Sidebar navigation: Home, My Documents, Shared with Me, Favorites, Recent, Trash, Folders, Team Workspace, Activity, and Settings
  - Live database-driven statistics (Total Documents, Shared Documents, Recent Activity, Team Members)
  - Global search across document titles, owners, and Draft.js content blocks
  - Custom colored folders, move-to-folder, duplicate, favorite, soft delete (Trash), restore, and permanent delete
- **Rich-Text Editor (Draft.js)**
  - Inline formatting: Bold, Italic, Underline, Strikethrough, Inline Code, Text Colors, and Highlighting
  - Block formatting: Headings (H1–H3), Paragraph, Ordered/Unordered Lists, Blockquotes, Code Blocks, and Text Alignment (Left, Center, Right, Justify)
  - Undo/Redo, keyboard shortcuts (`Ctrl/Cmd+B`, `Ctrl/Cmd+I`, `Ctrl/Cmd+U`, `Ctrl/Cmd+S`, `Tab` list indent), word/character/block counts
  - Lossless JSON serialization via `convertToRaw()` and `convertFromRaw()`
  - Autosave, manual save, save status indicator, and read-only enforcement for Viewers
- **Real-Time Collaboration (Socket.IO)**
  - Document-specific rooms (`join-document`, `leave-document`) with server-side permission verification
  - Live broadcast (`document-update` / `receive-document-update`) and initial room synchronization on join
  - Real-time collaborator avatars, online/offline presence, and typing/editing indicators (`editing-status`)
  - Optimistic version conflict detection (`document-conflict`) with safe recovery options
  - Debounced Firestore persistence to minimize database write overhead
  - Automatic reconnection and token refresh handling
- **Sharing, Team Workspace & Activity Log**
  - Role-based access control (`OWNER`, `EDITOR`, `VIEWER`) enforced in Express API, Socket.IO server, and `firestore.rules`
  - General link access controls (`restricted`, `anyone_view`, `anyone_edit`) and copyable share links
  - Team member roster with online status and workspace management
  - Persistent audit trail (`activities/`) tracking creations, edits, shares, invites, deletions, and restorations

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 18, Vite, Draft.js (`convertToRaw` / `convertFromRaw`), React Router DOM v6, CSS3, Lucide React, Socket.IO Client, React Context API |
| **Backend** | Node.js, Express.js, Socket.IO, Firebase Admin SDK, Helmet, CORS |
| **Database & Auth** | Firebase Authentication, Firebase Firestore, Firestore Security Rules |
| **Testing** | Node.js Test Runner (`node:test`), Vitest, React Testing Library |

---

## Screenshots

> Add application screenshots here after capturing from your local deployment:
> - `docs/screenshots/dashboard.png` — SyncSpace Dashboard & Document Cards
> - `docs/screenshots/editor-collab.png` — Draft.js Rich-Text Editor with Live Collaborators Panel
> - `docs/screenshots/share-modal.png` — Role-Based Sharing & Permissions Dialog
> - `docs/screenshots/team-activity.png` — Team Workspace & Activity Timeline

---

## Project Architecture

```text
+-----------------------+        HTTPS (REST + Bearer ID Token)        +------------------------+
|   React + Vite SPA    | -------------------------------------------> |   Express.js Backend   |
|  - Draft.js Editor    |                                              |  - authMiddleware      |
|  - Auth & Contexts    | <====== Socket.IO (Auth + Live Sync) ======> |  - wsCollaboration     |
|  - Firestore Client   |                                              |  - DocumentService     |
+-----------------------+                                              +------------------------+
            |                                                                       |
            | Firebase Web SDK (Auth, Folders, Workspaces, Activities)              | Firebase Admin SDK
            v                                                                       v
+---------------------------------------------------------------------------------------------------+
|                           Firebase Authentication & Cloud Firestore                               |
|                Collections: users/ · documents/ · workspaces/ · folders/ · activities/            |
+---------------------------------------------------------------------------------------------------+
```

1. **Authentication Flow**: Users sign in on the client using Firebase Auth (`Email/Password` or `Google`). The client attaches the Firebase ID Token (`Authorization: Bearer <token>` for REST and `auth: { token }` for Socket.IO) on every server request.
2. **Real-Time Synchronization**: On opening `/doc/:id`, the client fetches the document via `GET /api/documents/:id`, connects to Socket.IO, and emits `join-document`. The server verifies the Firebase token and resolves the user's role (`OWNER`, `EDITOR`, `VIEWER`). Edits emit `document-update` with `baseVersion`; the server validates permissions and version sequence, broadcasts `receive-document-update` to room peers, and schedules a debounced Firestore write.
3. **Conflict Handling**: If a client submits an update against a stale `baseVersion`, the server emits `document-conflict` instead of silently overwriting newer edits, allowing the user to load the latest server version or explicitly publish theirs.

---

## Folder Structure

```text
SyncSpace/
├── client/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   ├── .env.example
│   └── src/
│       ├── components/
│       │   ├── Avatar.jsx
│       │   ├── BrandLogo.jsx
│       │   ├── CollaboratorsPanel.jsx
│       │   ├── DocumentCard.jsx
│       │   ├── EditorToolbar.jsx
│       │   ├── ProtectedRoute.jsx
│       │   ├── ShareModal.jsx
│       │   └── Sidebar.jsx
│       ├── contexts/
│       │   ├── AuthContext.jsx
│       │   ├── ConfirmContext.jsx
│       │   └── ToastContext.jsx
│       ├── firebase/
│       │   └── config.js
│       ├── hooks/
│       │   └── useCollaboration.js
│       ├── pages/
│       │   ├── ActivityPage.jsx
│       │   ├── DashboardPage.jsx
│       │   ├── DocumentEditorPage.jsx
│       │   ├── ForgotPasswordPage.jsx
│       │   ├── LoginPage.jsx
│       │   ├── RegisterPage.jsx
│       │   ├── SettingsPage.jsx
│       │   └── TeamPage.jsx
│       ├── services/
│       │   ├── apiClient.js
│       │   └── firestoreService.js
│       ├── styles/
│       │   └── global.css
│       ├── tests/
│       │   └── draftEditor.test.jsx
│       ├── utils/
│       │   ├── draftUtils.js
│       │   └── formatters.js
│       ├── App.jsx
│       └── main.jsx
├── server/
│   ├── config/
│   │   └── firebaseAdmin.js
│   ├── controllers/
│   │   ├── collaborationController.js
│   │   └── documentController.js
│   ├── middleware/
│   │   ├── authMiddleware.js
│   │   └── errorMiddleware.js
│   ├── routes/
│   │   ├── collaborationRoutes.js
│   │   └── documentRoutes.js
│   ├── services/
│   │   ├── documentService.js
│   │   └── wsCollaboration.js
│   ├── tests/
│   │   └── syncspace.test.js
│   ├── app.js
│   ├── package.json
│   ├── server.js
│   └── .env.example
├── firestore.rules
├── package.json
├── .gitignore
└── README.md
```

---

## Installation Instructions

### Prerequisites
- **Node.js** v18+ (tested with Node v26.14.0)
- **npm** v9+
- A **Firebase** project with Authentication and Cloud Firestore enabled

### 1. Clone and Install Dependencies

```bash
git clone <your-repository-url>
cd SyncSpace

# Install root workspace tools
npm install

# Install backend dependencies
npm --prefix server install

# Install frontend dependencies (use --legacy-peer-deps for Draft.js + React 18)
npm --prefix client install --legacy-peer-deps
```

---

## Firebase Configuration

1. Go to the [Firebase Console](https://console.firebase.google.com/) and create a new project (e.g., `syncspace-app`).
2. **Authentication**:
   - Navigate to **Build -> Authentication -> Get started**.
   - Enable **Email/Password** provider.
   - Enable **Google** provider and set a support email.
3. **Cloud Firestore**:
   - Navigate to **Build -> Firestore Database -> Create database**.
   - Start in production mode, then deploy the security rules from `firestore.rules`.
4. **Web App Credentials (for `client/.env`)**:
   - Go to **Project Settings -> General -> Your apps -> Add app (Web)**.
   - Copy `apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, and `appId`.
5. **Service Account Key (for `server/.env`)**:
   - Go to **Project Settings -> Service accounts -> Generate new private key**.
   - Copy `project_id`, `client_email`, and `private_key` into `server/.env` (never commit this JSON file).

---

## Environment Variable Setup

Create `client/.env` from `client/.env.example`:

```bash
cp client/.env.example client/.env
```

```env
VITE_FIREBASE_API_KEY=your_firebase_api_key
VITE_FIREBASE_AUTH_DOMAIN=your_project_id.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_project_id.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=your_messaging_sender_id
VITE_FIREBASE_APP_ID=your_firebase_app_id

VITE_API_URL=http://localhost:5000
VITE_SOCKET_URL=http://localhost:5000
```

Create `server/.env` from `server/.env.example`:

```bash
cp server/.env.example server/.env
```

```env
PORT=5000
CLIENT_ORIGIN=http://localhost:5173
NODE_ENV=development

FIREBASE_PROJECT_ID=your_project_id
FIREBASE_CLIENT_EMAIL=firebase-adminsdk-xxxxx@your_project_id.iam.gserviceaccount.com
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nYOUR_PRIVATE_KEY_HERE\n-----END PRIVATE KEY-----\n"
```

---

## Database Configuration

SyncSpace uses five Firestore collections:
- `users/{userId}` — User display name, email, avatar URL, online status, and `lastActive` timestamp.
- `documents/{documentId}` — Document title, Draft.js `convertToRaw()` JSON `content`, `ownerId`, `ownerEmail`, `workspaceId`, `folderId`, `collaborators`, `collaboratorEmails`, `editorEmails`, `viewerEmails`, `linkAccess`, `isFavorite`, `isTrashed`, `version`, `createdAt`, and `updatedAt`.
- `workspaces/{workspaceId}` — Team workspace metadata, members list, and roles.
- `folders/{folderId}` — User-created folders (`name`, `color`, `ownerId`).
- `activities/{activityId}` — Audit log events (`document_created`, `document_edited`, `document_shared`, `collaborator_invited`, `document_deleted`, `document_restored`).

Deploy the security rules in `firestore.rules` via Firebase CLI or the Firebase Console Rules editor:

```bash
firebase deploy --only firestore:rules
```

---

## Running the Application

### Run Backend Only

```bash
npm run dev:server
# or for production:
npm --prefix server start
```

Verify the server is running at `http://localhost:5000/api/health`.

### Run Frontend Only

```bash
npm run dev:client
```

Open `http://localhost:5173` in your browser.

### Run Both Simultaneously

```bash
npm run dev
```

### Build Frontend for Production

```bash
npm run build
```

---

## Testing & Verification

### Automated Tests

```bash
# Run backend REST API, permissions, and multi-client Socket.IO integration tests
npm --prefix server test

# Run frontend Draft.js serialization and editor component tests
npm --prefix client test
```

### Manual Multi-Session Collaboration Test

1. Start both backend and frontend (`npm run dev`).
2. Open **Browser Session A** (normal window) at `http://localhost:5173` and sign in as **User A**.
3. Create a new document, add formatted headings/lists, and click **Share**. Invite **User B**'s email as **Editor** (or set link access to **Anyone with link can edit**) and copy the document URL.
4. Open **Browser Session B** (Incognito/Private window or a second browser) and sign in as **User B**. Open the shared document URL.
5. Verify both users appear in the **Collaborators** panel and header avatar stack.
6. Type and apply formatting in Session A — Session B updates automatically without refreshing.
7. Change Session B's role to **Viewer** in the Share modal — Session B switches to read-only mode immediately.

---

## Known Limitations

- **Block/Snapshot Synchronization vs. CRDT**: Real-time collaboration uses versioned Draft.js raw document snapshots (`baseVersion` + optimistic conflict detection) rather than character-level CRDT/OT merging. Simultaneous edits in the exact same millisecond by two editors trigger a conflict resolution banner rather than silent overwrites.
- **Firebase Credentials**: Running full end-to-end persistence and authentication against cloud Firestore requires valid Firebase Web SDK and Admin SDK credentials in `client/.env` and `server/.env` (or Firebase Local Emulator Suite).
