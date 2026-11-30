<p align="center">
  <img src="./assets/kintsugi-logo.jpg" alt="Kintsugi — The X9 Mesh Browser" width="760" />
</p>

# Kintsugi

[![CI](https://github.com/xirtus/kintsugi/actions/workflows/ci.yml/badge.svg)](https://github.com/xirtus/kintsugi/actions/workflows/ci.yml)

**The Post-Apple Liquid Glass Browser for the [X9 Protocol](https://github.com/xirtus/x9).**

*Kintsugi* (金継ぎ — "golden joinery") is a browser built from the ground up to repair the cracks of the legacy web—replacing multi-megabyte HTML/CSS/JS bundles, polling REST APIs, cookies, and central Certificate Authorities with **~1 KiB binary `SXUI` scene graphs**, **capability-sandboxed `hash://` WebAssembly applets**, **Plan 9 live namespaces**, and **zero-copy `SXP9` binary wire framing**.

---

## Architecture & Spaces

<p align="center">
  <img src="./assets/kintsugi-overview-map.jpg" alt="Kintsugi — The X9 Mesh Browser Architecture & Spaces" width="100%" />
</p>

| Space | URI Scheme | What It Does |
| :--- | :--- | :--- |
| **Browse** | `x9://` · `xp://` · `x://` · `sex://` | Renders compact binary `SXUI` (`/ui/index`) trees as native Post-Apple Liquid Glass UI—metric cards with sparklines, interactive controls, 3D spatial mesh constellation, and 60fps BLAKE3-verified `hash://` WASM applets. |
| **Namespace Finder** | `live://` | macOS Finder-inspired split view over mounted Plan 9 synthetic filesystems (`/`, `/telemetry/*`, `/gpu0/*`, `/actions/*`, `/net/*`) with Preview / Hex / SXUI modes and zero-polling live `StreamSub` updates. |
| **Trust & PKU Lab** | `cap://` | Inspect 208-byte Ed25519 `CapToken`s, mint monotonically attenuated child capabilities via `Opcode::CapGrant`, switch session PKU isolation domains via `Opcode::Attach`, and test policy enforcement live. |
| **Swarm Vault** | `hash://blake3:…` | Drag-and-drop local files to chunk and persist them via 64 KiB `Opcode::HashPut`, inspect pinned swarm blobs, and download/verify immutable assets via `HashFetch`/`HashChunk` with pure-TypeScript BLAKE3-256 verification. |

---

## Key Capabilities

- **Post-Apple Liquid Glass + Logic Noir UI:** Frosted glass chrome (`blur(28px) saturate(180%)`), specular hairline highlights, `Geist` + `SF Pro` typography, and seamless **Logic Noir Dark** / **Daylight Alabaster Light** theme switching.
- **Multi-Tab, Persistent Bookmarks & `⌘K` Spotlight:** Safari/Arc-style floating tab strip (`⌘T` new tab, `⌘W` close tab, `⌘L` focus address bar), tactile Kintsugi gold star (`★`/`☆`) bookmarking persisted to `localStorage` (`kintsugi.bookmarks.v1`) with a compact sidebar section, and `⌘K` Spotlight command palette fuzzy-searching bookmarks, pinned/discovered peers, XP apps, spaces, and `hash://` blobs.
- **Live `/net/peers` Auto-Discovery:** Automatically surfaces newly discovered LAN/WAN peers from your connected X9 daemon in the sidebar using 0-byte `Status::NotModified` BLAKE3 ETag caching.
- **Byte-for-Byte X9 Binary Wire Engine (`src/sxp/`):**
  - `wire.ts` — 32-byte `SXP9` `FrameHeader`, 16-byte `OpHeader`, compound pipelining, transparent `FLAG_COMPRESSED` LZ block decompression, `NodeStat`, `CondReadReq`, `HashPut`, `Attach`, `CapGrant`.
  - `ui.ts` — Binary `SXUI` scene graph encoder/decoder matching `sxp-ui` byte-for-byte.
  - `wasmRuntime.ts` — Fetches `.wasm` blobs over `HashFetch`, verifies BLAKE3-256 before `WebAssembly.compile`, caches compiled `WebAssembly.Module`s by digest, and enforces `CapToken` rights inside the `sxp_host` sandbox.
  - `simulator.ts` — Built-in offline Loopback SXP Simulator so Kintsugi is immediately interactive even without a running daemon.
- **Tucked-Away Frosted Wire Inspector:** Inspect live `SXP9` binary frames, RTT, ETag Cache Hits, LZ compression bytes saved, and raw hex dumps on demand.

---

## Quickstart

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.

- **With a live X9 node ([xirtus/x9](https://github.com/xirtus/x9)):** Kintsugi automatically connects to `ws://127.0.0.1:7979/sxp` using raw binary `SXP9` frames.
- **Standalone / Offline:** If no local daemon is running, Kintsugi seamlessly falls back to its built-in binary Loopback SXP Simulator.

### Native Desktop App (Tauri v2 & OS URL Schemes)

Kintsugi ships with a lightweight native macOS / Desktop shell in `src-tauri/` with Post-Apple overlay chrome, automatic local `x9d` startup (non-fatal if absent—falls back to the loopback simulator), and OS-level URL scheme registration (`x9://`, `xp://`, `live://`, `hash://`, `cap://`) via `src-tauri/Info.plist`:

```bash
# Run with Tauri CLI (recommended during development)
npx @tauri-apps/cli dev

# Or run the Rust desktop shell directly (requires `npm run build` first)
npm run build
cd src-tauri && cargo run -- x9://local/apps/wasm
```

Clicking any `x9://…`, `xp://…`, `live://…`, `hash://…`, or `cap://…` deep link on macOS—or passing a URI on the command line or via `#uri=x9://…`—forwards it directly into Kintsugi's active navigation pipeline.

### Unit Tests & Production Build

```bash
npm test
npm run build
```

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `⌘K` / `Ctrl+K` | Open Spotlight Command Palette |
| `⌘T` / `Ctrl+T` | Open New Tab |
| `⌘W` / `Ctrl+W` | Close Active Tab |
| `⌘L` / `Ctrl+L` | Focus Omni-Address Bar |
| `⌘\` / `Ctrl+\` | Toggle Vibrancy Sidebar |

---

## Related

- **Protocol, Daemon, CLI & Benchmarks:** [https://github.com/xirtus/x9](https://github.com/xirtus/x9)
- **License:** GPL-3.0-or-later ([LICENSE](./LICENSE))
