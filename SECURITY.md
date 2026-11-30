# Security Policy

Kintsugi is designed from the ground up to eliminate the legacy web's ambient authority, unverified dynamic script loading, and cookie-based session hijacking.

## Security Architecture

### 1. Strict Separation of Presentation (`SXUI`) vs. Capability Authority (`CapToken` + PKU)
- **Declarative Presentation Only (`SXUI`):** Remote nodes serve compact binary `SXUI` scene graphs (`/ui/index`) rather than arbitrary HTML/JavaScript bundles. Presentation trees contain layout, typography, telemetry bindings, and declared action paths — never executable script payloads or ambient credentials.
- **Explicit Capability Authority (`CapToken`):** Every privileged operation over `SXP9` is authorized by a fixed 208-byte Ed25519-signed `CapToken` binding an issuer, subject, `u16` rights bitmask (`READ`, `WRITE`, `STREAM`, `EXEC`, `DELEGATE`), `u32` PKU isolation domain, expiry timestamp, and a normalized `pathPrefix` (max 64 UTF-8 bytes, rejecting `..` path traversal).
- **Monotonic Attenuation & PKU Domain Binding:** Child capabilities minted via `Opcode::CapGrant` can only narrow rights, tighten path prefixes, and shorten expiration — never escalate. Session isolation domains are bound explicitly via `Opcode::Attach` and enforced per frame via `FrameHeader.pkuDomain`.

### 2. BLAKE3-256 Cryptographic Verification Before `WebAssembly.compile`
- All `hash://blake3:<64-hex>` WebAssembly applets are fetched in chunked `HashFetch` / `HashChunk` binary frames via `SxpClient`.
- Before `WebAssembly.compile(...)` is ever invoked, `loadVerifiedWasmModule` (`src/sxp/wasmRuntime.ts`) recomputes the full **BLAKE3-256** digest of the assembled payload in pure TypeScript (`src/sxp/blake3.ts`) and verifies an exact 256-bit match against the requested URI digest.
- Any 1-bit mismatch immediately aborts execution with a `BLAKE3 integrity violation` error before compilation or instantiation.
- Verified `WebAssembly.Module` instances are cached strictly by their lowercase 64-character BLAKE3-256 hex digest.

### 3. Capability-Sandboxed `sxp_host` WASM Imports
- Verified WebAssembly applets are instantiated with a minimal, explicitly constructed `sxp_host` import object.
- **Zero Ambient Browser Authority:** Applets receive **no access** to the DOM, `window`, `document`, `localStorage`, `cookies`, `fetch`, or `WebSocket`.
- Any host interaction requested through `sxp_host` is mediated by Kintsugi and checked against the active `CapToken`'s rights and path prefix.

### 4. Binary Wire & Storage Hygiene
- All incoming and outgoing `SXP9` frames are bounds-checked and validated (`parseAndValidateFrame` in `src/sxp/wire.ts`) before dispatch or rendering.
- Bookmark imports (`kintsugi-bookmarks.json`) validate every URI against `parseSxpUri` and deduplicate entries without executing any imported content.

## Reporting a Vulnerability

If you discover a security vulnerability in Kintsugi (such as a `CapToken` attenuation bypass, `SXUI` parser crash/XSS vector, BLAKE3 verification flaw, or `sxp_host` sandbox escape):

1. **Do not open a public GitHub issue** for unpatched security vulnerabilities.
2. Report it privately via [GitHub Security Advisories](https://github.com/xirtus/kintsugi/security/advisories/new) on `xirtus/kintsugi`.
3. Include a clear description of the issue, reproduction steps (or a failing Vitest test / binary frame fixture), and the affected commit SHA or version.

We aim to acknowledge reports within **48 hours** and coordinate a fix and disclosure timeline with you.
