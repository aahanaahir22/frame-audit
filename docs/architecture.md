# Frame Audit architecture

```mermaid
flowchart TD
  A["Public NIGHT SIGNAL demo"] --> B["Shared TypeScript audit engine"]
  C["Authenticated campaign editor and reviewer"] --> D["Next.js review API"]
  D --> B
  D --> E["Better Auth sessions and workspace membership"]
  D --> F["PostgreSQL revisions, artwork and evidence"]
  F --> G["Signed approval receipt"]
  G --> H["CLI and launch gate"]
  H --> B
```

Vercel serves the public demo and the authenticated workspace from the same project. The demo uses fixtures and local browser state. The review API independently authenticates the session, checks workspace membership and filters draft content by role. A review URL selects a revision within that workspace.

PostgreSQL stores immutable submitted snapshots, separate single-winner decisions, original artwork and rendered JPEG evidence. Draft concurrency uses a campaign row lock and an expected revision hash. Receipt verification uses a trusted Ed25519 public key, the expected revision ID, the shared audit engine and the actual artwork bytes.
