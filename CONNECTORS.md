# Remote MCP consent and owner connections (development)

## Browser routes

- `/integraciones`: derives the copyable connector URL from `RITNAVE_API_URL + /mcp`; lists only the current owner's active grants via the authenticated bridge. Revocation requires confirmation, DELETE success, then reloads the list. Errors are not shown as an empty list. No localStorage/fake connection state.
- `/conectar/claude?request_id=<opaque>`: exactly one opaque request ID (ASCII letters/digits/underscore/hyphen, 1–256 characters); displays the verified Ritnave email, client-declared name, requested scopes and expiration. Explicit native POST approval/denial, never approval on GET or automatic approval after login. Unknown/empty scopes and expired requests cannot be approved.
- Existing Firebase email/password login resumes only allowlisted internal `next` destinations (`/estudio`, `/integraciones`, or a valid consent request). A new login still requires explicit consent.

## Backend contract

Read-only reference: sibling `ritnave-remote-mcp/ritnave/oauth.py`. No backend changes are required by this frontend patch.

| Same-origin bridge | Backend | Response |
| --- | --- | --- |
| GET `/api/connectors/requests/:id` | GET `/oauth/requests/:id` | `{client_name, scopes, expires_at}`; bridge adds verified `account` email |
| POST `/api/connectors/requests/:id/approve` | POST `/oauth/requests/:id/approve` | Backend `{redirect_url}` becomes browser HTTP 303 |
| POST `/api/connectors/requests/:id/deny` | POST `/oauth/requests/:id/deny` | Same HTTP 303 with denial callback |
| GET `/api/connectors/connections` | GET `/oauth/connections` | `{connections:[{id,client_name,scopes,created_at,expires_at}]}` |
| DELETE `/api/connectors/connections/:id` | DELETE `/oauth/connections/:id` | HTTP 204 |

All upstream calls use the server's freshly verified Firebase ID token, never a caller Authorization/owner header. Refreshed HttpOnly session cookies survive success, failure and redirects. No caller body, owner selector, cookie or query parameters are forwarded. Backend grant IDs are 64-character lowercase SHA-256 digests (the bridge accepts opaque IDs; backend remains authoritative). The backend enforces owner, tenant/project, email allowlist, request one-time use, expiry and revocation.

Native consent POSTs additionally require exactly one URL-encoded `account` field matching the email freshly verified from the cookie. This is an assertion against account-switch races, **not** an identity source. Form bodies are capped at 1 KiB. The backend POST has no body. Non-GET requests require exact configured `APP_ORIGIN` and reject `Sec-Fetch-Site: cross-site`; missing Origin is rejected too. No permissive CORS.

Only exact registered callback bases are allowed: `https://claude.ai/api/mcp/auth_callback`, `https://claude.com/api/mcp/auth_callback`, or explicit-port HTTP `localhost`/`127.0.0.1` `/callback` (ports 1–65535). Query strings carrying backend-generated code/error/state are preserved. No userinfo, fragments, whitespace, backslashes, alternate paths/hosts or URL-normalized lookalikes. Native navigation avoids fetch following the external OAuth redirect.

Consent/integration pages deny framing and set `Referrer-Policy: same-origin` (important: `no-referrer` on the form document can suppress the native POST Origin). API responses use `private, no-store`, `no-referrer`, and `nosniff`; page robots metadata excludes indexing.

Scopes are backend `jobs:read` and `jobs:write`. Authorization itself does not upload audio or start a GPU job. Grants are independent of later browser login changes. The bridge preserves backend 410 (expired), 409 (already used), 404 (unknown), and 429 with `Retry-After`, and renders actionable recovery guidance rather than claiming missing configuration. These statuses require the matching backend hardening release; older backends returning 400 remain generic errors.

## Configuration and verification boundaries

Reuse existing `FIREBASE_AUTH_PROJECT_ID`, optional actual `FIREBASE_AUTH_TENANT_ID`, `FIREBASE_WEB_API_KEY`, `SESSION_SECRET`, `APP_ORIGIN`, and `RITNAVE_API_URL`. `/integraciones` explicitly reports missing configuration and does not invent a connector URL. Backend OAuth must be enabled/configured with matching web origin, Firebase project/tenant and owner policy before a live Claude connection can succeed.

For Netlify PR previews only, `next.config.ts` pins the public dev API URL and build-provided preview origin into the server artifact; no secrets are embedded. This prevents inherited production runtime variables from redirecting the proxy to production. `getConfig()` validates the exact `deploy-preview-<number>--ritnave.netlify.app` hostname and fails closed if the preview origin is absent/invalid. Production and branch contexts retain their existing environment routing. OAuth consent still requires the backend's explicit matching `MCP_WEB_ORIGIN`; a locally correct preview is not proof of a deployed backend or real login.

Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e -- --workers=1`. The current Playwright config starts an isolated dev server at `http://127.0.0.1:3100` with deliberately fake test-only Firebase/API/session configuration; it refuses to reuse an existing server. The entire suite passed without externally supplied environment variables. Do not point fixtures at production. An explicit `PLAYWRIGHT_BASE_URL` instead targets an already-running server, so use that only for an appropriate development instance.

Unit/wiring tests exercise actual Next route handlers, RSA JWT verification, encrypted sessions, token refresh propagation, two owner identities, route/Origin allowlists, bounded account assertion, response field projection and callback restrictions. External Firebase/JWKS/backend responses are substituted. Browser tests exercise rendering, navigation/login resumption, confirmation/revoke, failure states, expiry/unknown permissions, native POST+303 to a real local callback fixture, and actual HTTP route CSRF/session/framing behavior. These are **not** evidence of a live Firebase/Firestore/Claude OAuth round trip. No credentials, backend deployment, production traffic, permission changes, commits or GPU work are needed for these checks.
