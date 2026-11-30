# Jerry Engineering Control Plane API

## Owner isolation and storage

The HTTP API derives the engineering tenant from the authenticated Firebase UID. The UID is hashed with SHA-256 before it is used in filesystem paths. Each owner receives a separate SQLite control-plane database and isolated workspace directory; client-supplied owner identifiers are never accepted.

Configure these server-side paths:

- `JERRY_ENGINEERING_DATA_ROOT`: persistent directory for per-owner SQLite databases.
- `JERRY_ENGINEERING_ROOT`: persistent directory for per-owner project workspaces.

**Deployment requirement:** both directories must be on durable persistent storage. A container's ephemeral filesystem is not an acceptable production location. Until a persistent volume is configured and verified, do not rely on these local engineering records for durable production data. The implementation does not yet mirror workspace files into Neon Object Storage.

## Authenticated endpoints

All endpoints require Firebase authentication.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/engineering/agents` | List specialist role definitions and connection flags |
| GET | `/api/engineering/projects` | List the authenticated owner's projects |
| POST | `/api/engineering/projects` | Create a new or existing-system workspace |
| GET | `/api/engineering/projects/:projectId` | Read project, tasks, dependencies, checkpoints and audit history |
| POST | `/api/engineering/projects/:projectId/tasks` | Add proposed work to the queue |
| PUT | `/api/engineering/tasks/:workItemId/dependencies` | Update validated same-project dependencies |
| PUT | `/api/engineering/tasks/:workItemId/status` | Update permitted task state |
| POST | `/api/engineering/projects/:projectId/checkpoints` | Create a verified file snapshot checkpoint |

Mutating routes also require the shared emergency-stop control to be available and clear. If the shared control cannot be read, mutations fail closed.

## Execution boundaries

- Specialist entries are role definitions; every current role reports `connected: false`.
- No agent worker or task execution runtime is connected.
- The API rejects attempts to mark work as `running` until a worker is actually connected.
- Work completion requires independent verification evidence in the control plane.
- Approval-required tasks remain gated; this API does not grant approvals.
- Production deployment, external publication, physical actuation and financial commitments require separate owner authorization.

## Android compatibility

The dashboard uses the existing authenticated `apiFetch` / `apiJson` client and is integrated into Jerry's main navigation. It is part of the web assets packaged into the Android WebView build. Android 10 emulator smoke verification remains a separate release gate.
