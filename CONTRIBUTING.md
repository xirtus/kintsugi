# Contributing to Kintsugi

Thank you for your interest in contributing to **Kintsugi** — the Post-Apple Liquid Glass browser for the [X9 Protocol](https://github.com/xirtus/x9).

## Development Setup

### Prerequisites
- **Node.js** 20+ and **npm**
- *(Optional)* A running X9 daemon (`lugosid`) from [xirtus/x9](https://github.com/xirtus/x9) listening on `ws://127.0.0.1:7979/sxp`. Without a live daemon, Kintsugi automatically runs against its built-in binary Loopback SXP Simulator.

### Local Commands

```bash
# Install dependencies
npm install

# Start Vite dev server at http://localhost:5173
npm run dev

# Run the Vitest unit test suite
npm test

# Type-check (tsc --noEmit) and build production bundle
npm run build
```

## Protocol Parity with `xirtus/x9`

Kintsugi's binary engine in `src/sxp/` must remain **byte-for-byte compatible** with the Rust reference crates in [xirtus/x9](https://github.com/xirtus/x9):

| Kintsugi Module | X9 Reference Crate | Scope |
| :--- | :--- | :--- |
| `src/sxp/wire.ts` | `sxp-wire` | 32-byte `SXP9` `FrameHeader`, 16-byte `OpHeader`, compound pipelining, `FLAG_COMPRESSED` LZ block framing, `NodeStat`, `CondReadReq`, `HashPut`, `Attach`, `CapGrant` |
| `src/sxp/cap.ts` | `sxp-cap` | 208-byte `CapToken` layout, rights bitmask, monotonic attenuation, `xp://` / `x9://` / `live://` / `hash://` / `cap://` URI parsing |
| `src/sxp/ui.ts` | `sxp-ui` | Binary `SXUI` scene graph encoder/decoder |
| `src/sxp/blake3.ts` | `blake3` | Pure-TypeScript BLAKE3-256 digest verification |

When changing any wire struct, opcode, status code, or `SXUI` tag:
1. Verify field offsets, endianness, and magic bytes against `xirtus/x9`.
2. Add or update unit tests in `src/sxp/__tests__/` covering both encoding and decoding round-trips.

## Design & Code Guidelines

- **Design System:** Preserve the **Post-Apple Liquid Glass** materiality across both **Logic Noir Dark** (`[data-theme='dark']`) and **Daylight Alabaster Light** (`[data-theme='light']`) using the CSS variables in `src/styles/theme.css`.
- **Zero Ambient Authority:** Never inject raw untrusted HTML or grant WASM applets access to browser globals (`window`, `document`, `cookies`, `fetch`).
- **Keep Changes Focused:** Ensure `npm test` and `npm run build` pass with zero TypeScript errors before opening a pull request.

## Submitting a Pull Request

1. Fork the repository and create a feature branch from `main`.
2. Make your changes and add tests for new protocol or UI utility logic.
3. Run `npm test && npm run build` locally.
4. Open a pull request describing what changed, why, and how it was verified.
