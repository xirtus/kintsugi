import { describe, expect, it, vi } from 'vitest';
import { blake3Hex, bytesToHex, hexToBytes } from '../blake3';
import {
  CAP_TOKEN_LEN,
  CapError,
  Rights,
  attenuateCapToken,
  authorizeCapToken,
  capTokenFromBase64Url,
  capTokenToUri,
  decodeCapToken,
  encodeCapToken,
  mintCapToken,
  parseSxpUri,
} from '../cap';
import {
  MutationState,
  SxpClient,
  SxpTimeoutError,
  UNCERTAIN_MUTATION_LABEL,
} from '../client';
import { NO_NODE, UI_MAGIC, UI_VERSION, UiBuilder, UiKind, UiStyle, getChildren, parseUiTree } from '../ui';
import { WasmAppletExports, buildBuiltinShaderWasm, isWasmBytes } from '../wasmRuntime';
import {
  ATTACH_TOKEN_LEN,
  COND_READ_LEN,
  FRAME_HEADER_LEN,
  FrameBuilder,
  FrameFlags,
  MimeType,
  NODE_STAT_LEN,
  NodeMode,
  Opcode,
  SXP_MAGIC,
  SXP_VERSION,
  Status,
  WireError,
  decodeAttachBody,
  decodeAttachResponse,
  decodeCapGrantBody,
  decodeCondReadBody,
  decodeNodeStat,
  decodeReadBody,
  decodeWalkBody,
  decompressBlock,
  encodeAttachBody,
  encodeCapGrantBody,
  encodeCondReadBody,
  encodeNodeStat,
  encodeReadBody,
  encodeWalkBody,
  parseAndValidateFrame,
  utf8Decode,
  utf8Encode,
} from '../wire';

/** Helper: encode a raw byte slice as an uncompressed-literal LZ4-style block for `decompressBlock`. */
function encodeLiteralOnlyLzBlock(raw: Uint8Array): Uint8Array {
  const len = raw.byteLength;
  const header = [
    len & 0xff,
    (len >>> 8) & 0xff,
    (len >>> 16) & 0xff,
    (len >>> 24) & 0xff,
  ];
  if (len === 0) return new Uint8Array(header);

  const out: number[] = [...header];
  if (len < 15) {
    out.push((len << 4) & 0xf0);
  } else {
    out.push(0xf0);
    let rem = len - 15;
    while (rem >= 255) {
      out.push(255);
      rem -= 255;
    }
    out.push(rem);
  }
  for (let i = 0; i < len; i++) out.push(raw[i]);
  return new Uint8Array(out);
}

describe('sxp/wire', () => {
  it('roundtrips compound FrameBuilder frames with 8-byte alignment', () => {
    const walkBody = encodeWalkBody(7, '/telemetry/summary');
    const readBody = encodeReadBody(0, 4096);

    const raw = new FrameBuilder(0x1122334455667788n, 42n, 3, FrameFlags.PKU_HANDOFF)
      .pushOp(Opcode.Walk, 0, Status.Ok, walkBody)
      .pushOp(Opcode.Read, 7, Status.Ok, readBody)
      .pushOp(Opcode.Clunk, 7, Status.Ok)
      .finish();

    const decoded = parseAndValidateFrame(raw);
    expect(decoded.header.magic).toBe(SXP_MAGIC);
    expect(decoded.header.version).toBe(SXP_VERSION);
    expect(decoded.header.flags & FrameFlags.COMPOUND).toBe(FrameFlags.COMPOUND);
    expect(decoded.header.flags & FrameFlags.PKU_HANDOFF).toBe(FrameFlags.PKU_HANDOFF);
    expect(decoded.header.opCount).toBe(3);
    expect(decoded.header.pkuDomain).toBe(3);
    expect(decoded.header.sessionId).toBe(0x1122334455667788n);
    expect(decoded.header.seq).toBe(42n);

    expect(decoded.ops).toHaveLength(3);
    expect(decoded.ops[0].header.opcode).toBe(Opcode.Walk);
    expect(decodeWalkBody(decoded.ops[0].body)).toEqual({ newFid: 7, path: '/telemetry/summary' });

    expect(decoded.ops[1].header.opcode).toBe(Opcode.Read);
    expect(decoded.ops[1].header.fid).toBe(7);
    expect(decodeReadBody(decoded.ops[1].body)).toEqual({ offset: 0, maxLen: 4096 });

    expect(decoded.ops[2].header.opcode).toBe(Opcode.Clunk);
    expect(decoded.ops[2].body.byteLength).toBe(0);
  });

  it('encodes and decodes 64-byte NodeStat', () => {
    const etag = new Uint8Array(32);
    for (let i = 0; i < 32; i++) etag[i] = i + 1;

    const encoded = encodeNodeStat({
      size: 123456789n,
      mtime: 1735689600n,
      etag,
      mime: MimeType.Sxui,
      mode: NodeMode.READABLE | NodeMode.STREAMABLE,
    });
    expect(encoded.byteLength).toBe(NODE_STAT_LEN);
    expect(NODE_STAT_LEN).toBe(64);

    const decoded = decodeNodeStat(encoded);
    expect(decoded.size).toBe(123456789n);
    expect(decoded.mtime).toBe(1735689600n);
    expect(decoded.etag).toEqual(etag);
    expect(decoded.mime).toBe(MimeType.Sxui);
    expect(decoded.mode).toBe(NodeMode.READABLE | NodeMode.STREAMABLE);
  });

  it('encodes and decodes 40-byte CondReadReq', () => {
    const etag = new Uint8Array(32).fill(0xab);
    const body = encodeCondReadBody(512, 8192, etag);
    expect(body.byteLength).toBe(COND_READ_LEN);
    expect(COND_READ_LEN).toBe(40);

    const decoded = decodeCondReadBody(body);
    expect(decoded.offset).toBe(512);
    expect(decoded.maxLen).toBe(8192);
    expect(decoded.ifNoneMatch).toEqual(etag);
  });

  it('encodes and decodes Attach and CapGrant payloads', () => {
    const tokenBytes = new Uint8Array(ATTACH_TOKEN_LEN);
    for (let i = 0; i < ATTACH_TOKEN_LEN; i++) tokenBytes[i] = (i * 7) & 0xff;

    const attachBody = encodeAttachBody(tokenBytes);
    expect(attachBody.byteLength).toBe(208);
    expect(decodeAttachBody(attachBody)).toEqual(tokenBytes);

    const pkuResp = new Uint8Array(4);
    new DataView(pkuResp.buffer).setUint32(0, 9, true);
    expect(decodeAttachResponse(pkuResp)).toBe(9);

    const subject = new Uint8Array(32).fill(0x5a);
    const grantBody = encodeCapGrantBody(subject, Rights.READ | Rights.STREAM, 1893456000n, '/telemetry');
    const decodedGrant = decodeCapGrantBody(grantBody);
    expect(decodedGrant.subject).toEqual(subject);
    expect(decodedGrant.rights).toBe(Rights.READ | Rights.STREAM);
    expect(decodedGrant.expiresAt).toBe(1893456000n);
    expect(decodedGrant.prefix).toBe('/telemetry');
  });

  it('decompresses overlapping RLE matches in decompressBlock', () => {
    // 1 literal 'A' (0x41), then match at offset=1 with length = 15 + 4 + 10 = 29 => total 30 'A's,
    // followed by 3 trailing literals 'XYZ' => total 33 bytes.
    const compressed = new Uint8Array([
      33, 0, 0, 0, // uncompressed_len = 33 LE
      0x1f,        // litLen = 1, mlNibble = 15 (extended)
      0x41,        // literal 'A'
      0x01, 0x00,  // offset = 1 LE (overlapping RLE copy)
      10,          // extended match length: 15 + 4 + 10 = 29
      0x30,        // trailing sequence: litLen = 3, match nibble = 0
      0x58, 0x59, 0x5a, // 'XYZ'
    ]);

    const decompressed = decompressBlock(compressed);
    expect(utf8Decode(decompressed)).toBe('A'.repeat(30) + 'XYZ');
  });

  it('transparently decompresses a full FrameFlags.COMPRESSED SXP9 frame', () => {
    const payloadText = 'Kintsugi compressed SXP9 payload '.repeat(4);
    const uncompressedFrame = new FrameBuilder(7n, 99n, 1, FrameFlags.RESPONSE)
      .pushOp(Opcode.Read, 3, Status.Ok, utf8Encode(payloadText))
      .finish();

    const rawPayload = uncompressedFrame.subarray(FRAME_HEADER_LEN);
    const compressedPayload = encodeLiteralOnlyLzBlock(rawPayload);

    const compressedFrame = new Uint8Array(FRAME_HEADER_LEN + compressedPayload.byteLength);
    compressedFrame.set(uncompressedFrame.subarray(0, FRAME_HEADER_LEN), 0);
    const view = new DataView(compressedFrame.buffer);
    view.setUint8(5, FrameFlags.RESPONSE | FrameFlags.COMPRESSED);
    view.setUint32(8, compressedPayload.byteLength, true);
    compressedFrame.set(compressedPayload, FRAME_HEADER_LEN);

    const parsed = parseAndValidateFrame(compressedFrame);
    expect(parsed.header.flags & FrameFlags.COMPRESSED).toBe(FrameFlags.COMPRESSED);
    expect(parsed.compressedBytes).toBe(compressedPayload.byteLength);
    expect(parsed.uncompressedBytes).toBe(rawPayload.byteLength);
    expect(parsed.ops).toHaveLength(1);
    expect(parsed.ops[0].header.opcode).toBe(Opcode.Read);
    expect(utf8Decode(parsed.ops[0].body)).toBe(payloadText);
  });

  it('rejects corrupt compressed blocks', () => {
    expect(() => decompressBlock(new Uint8Array([1, 2]))).toThrow(WireError);
  });
});

describe('sxp/ui', () => {
  it('roundtrips UiBuilder and parseUiTree across StackV, Metric, Button, and WasmApp', () => {
    const builder = new UiBuilder();
    const root = builder.add(NO_NODE, UiKind.StackV, UiStyle.FILL, 'Kintsugi Dashboard');
    const metric = builder.add(root, UiKind.Metric, UiStyle.MONO, 'RTT', 'live://local/telemetry/rtt');
    const button = builder.add(root, UiKind.Button, UiStyle.ACCENT, 'Rebalance Mesh', '/actions/rebalance', 77);
    const wasm = builder.add(
      root,
      UiKind.WasmApp,
      UiStyle.BORDER,
      'Liquid Gold Shader',
      'hash://blake3:' + 'a'.repeat(64),
      9,
    );

    const encoded = builder.encode();
    const tree = parseUiTree(encoded);

    expect(tree.header.magic).toBe(UI_MAGIC);
    expect(tree.header.version).toBe(UI_VERSION);
    expect(tree.header.rootIndex).toBe(0);
    expect(tree.header.nodeCount).toBe(4);
    expect(tree.byteLength).toBe(encoded.byteLength);

    expect(tree.nodes[root].kind).toBe(UiKind.StackV);
    expect(tree.nodes[root].label).toBe('Kintsugi Dashboard');

    const children = getChildren(tree, root);
    expect(children.map((c) => c.index)).toEqual([metric, button, wasm]);
    expect(children[0]).toMatchObject({
      kind: UiKind.Metric,
      flags: UiStyle.MONO,
      label: 'RTT',
      binding: 'live://local/telemetry/rtt',
    });
    expect(children[1]).toMatchObject({
      kind: UiKind.Button,
      flags: UiStyle.ACCENT,
      label: 'Rebalance Mesh',
      binding: '/actions/rebalance',
      actionId: 77,
    });
    expect(children[2]).toMatchObject({
      kind: UiKind.WasmApp,
      flags: UiStyle.BORDER,
      label: 'Liquid Gold Shader',
      binding: 'hash://blake3:' + 'a'.repeat(64),
      actionId: 9,
    });
  });
});

describe('sxp/cap', () => {
  it('parses all hybrid SXP URI schemes', () => {
    expect(parseSxpUri('x9://local/ui/index')).toEqual({ scheme: 'xp', node: 'local', path: '/ui/index' });
    expect(parseSxpUri('xp://beau-5090/apps/wasm')).toEqual({
      scheme: 'xp',
      node: 'beau-5090',
      path: '/apps/wasm',
    });
    expect(parseSxpUri('x://zimacube')).toEqual({ scheme: 'xp', node: 'zimacube', path: '/' });
    expect(parseSxpUri('sex://local/metaspace/xirtus')).toEqual({
      scheme: 'xp',
      node: 'local',
      path: '/metaspace/xirtus',
    });
    expect(parseSxpUri('live://local/telemetry/summary')).toEqual({
      scheme: 'live',
      node: 'local',
      path: '/telemetry/summary',
    });

    const digestHex = '0123456789abcdef'.repeat(4);
    const parsedHash = parseSxpUri(`hash://blake3:${digestHex}`);
    expect(parsedHash).toMatchObject({ scheme: 'hash', digestHex });
    if ('digest' in parsedHash) {
      expect(parsedHash.digest.byteLength).toBe(32);
    }

    expect(parseSxpUri('cap://ed25519:deadbeef/token123')).toEqual({
      scheme: 'cap',
      authority: 'ed25519:deadbeef',
      token: 'token123',
    });

    expect('error' in parseSxpUri('https://example.com')).toBe(true);
    expect('error' in parseSxpUri('hash://blake3:short')).toBe(true);
  });

  it('roundtrips 208-byte CapToken binary and cap:// URI encoding', () => {
    const issuer = new Uint8Array(32).fill(0x11);
    const subject = new Uint8Array(32).fill(0x22);
    const token = mintCapToken({
      issuer,
      subject,
      rights: Rights.READ | Rights.STREAM | Rights.DELEGATE,
      pkuDomain: 4,
      expiresAt: 1900000000n,
      pathPrefix: '/telemetry',
    });

    const encoded = encodeCapToken(token);
    expect(encoded.byteLength).toBe(CAP_TOKEN_LEN);
    expect(CAP_TOKEN_LEN).toBe(208);

    const decoded = decodeCapToken(encoded);
    expect(decoded.issuer).toEqual(issuer);
    expect(decoded.subject).toEqual(subject);
    expect(decoded.rights).toBe(Rights.READ | Rights.STREAM | Rights.DELEGATE);
    expect(decoded.pkuDomain).toBe(4);
    expect(decoded.expiresAt).toBe(1900000000n);
    expect(decoded.pathPrefix).toBe('/telemetry');
    expect(decoded.signature).toEqual(token.signature);

    const uri = capTokenToUri(token);
    const parsedUri = parseSxpUri(uri);
    expect('error' in parsedUri).toBe(false);
    if (!('error' in parsedUri) && parsedUri.scheme === 'cap') {
      const fromUri = capTokenFromBase64Url(parsedUri.token);
      expect(fromUri).not.toBeNull();
      expect(fromUri?.pathPrefix).toBe('/telemetry');
      expect(fromUri?.pkuDomain).toBe(4);
    }
  });

  it('enforces monotonic attenuation rejecting rights escalation and path escape', () => {
    const parent = mintCapToken({
      issuer: new Uint8Array(32).fill(0xaa),
      subject: new Uint8Array(32).fill(0xbb),
      rights: Rights.READ | Rights.STREAM | Rights.DELEGATE,
      pkuDomain: 2,
      expiresAt: 2000000000n,
      pathPrefix: '/telemetry',
    });

    // Valid narrowing
    const child = attenuateCapToken(parent, {
      newRights: Rights.READ,
      newExpiresAt: 1950000000n,
      newPrefix: '/telemetry/gpu0',
    });
    expect(child.rights).toBe(Rights.READ);
    expect(child.pathPrefix).toBe('/telemetry/gpu0');
    expect(() => authorizeCapToken(child, '/telemetry/gpu0/temp', Rights.READ, 2, 1900000000n)).not.toThrow();

    // Reject rights escalation (WRITE not held by parent)
    expect(() =>
      attenuateCapToken(parent, {
        newRights: Rights.READ | Rights.WRITE,
        newExpiresAt: 1950000000n,
        newPrefix: '/telemetry/gpu0',
      }),
    ).toThrow(CapError);

    try {
      attenuateCapToken(parent, {
        newRights: Rights.READ | Rights.EXEC,
        newExpiresAt: 1950000000n,
        newPrefix: '/telemetry',
      });
    } catch (err) {
      expect(err).toBeInstanceOf(CapError);
      expect((err as CapError).code).toBe('RightsEscalation');
    }

    // Reject path escape (sibling prefix and '..' traversal)
    try {
      attenuateCapToken(parent, {
        newRights: Rights.READ,
        newExpiresAt: 1950000000n,
        newPrefix: '/actions',
      });
      expect.unreachable('Expected PathEscape');
    } catch (err) {
      expect(err).toBeInstanceOf(CapError);
      expect((err as CapError).code).toBe('PathEscape');
    }

    try {
      attenuateCapToken(parent, {
        newRights: Rights.READ,
        newExpiresAt: 1950000000n,
        newPrefix: '/telemetry/../secrets',
      });
      expect.unreachable('Expected PathEscape on traversal');
    } catch (err) {
      expect(err).toBeInstanceOf(CapError);
      expect((err as CapError).code).toBe('PathEscape');
    }

    // Reject delegation from a child without DELEGATE right
    try {
      attenuateCapToken(child, {
        newRights: Rights.READ,
        newExpiresAt: 1900000000n,
        newPrefix: '/telemetry/gpu0',
      });
      expect.unreachable('Expected CannotDelegate');
    } catch (err) {
      expect(err).toBeInstanceOf(CapError);
      expect((err as CapError).code).toBe('CannotDelegate');
    }
  });
});

describe('sxp/blake3', () => {
  it('matches official BLAKE3-256 empty-string test vector', () => {
    expect(blake3Hex(new Uint8Array(0))).toBe(
      'af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262',
    );
  });

  it('hashes multi-chunk payloads deterministically and roundtrips hex helpers', () => {
    const payload = new Uint8Array(2500);
    for (let i = 0; i < payload.length; i++) payload[i] = i & 0xff;
    const hex = blake3Hex(payload);
    expect(hex).toHaveLength(64);
    const bytes = hexToBytes(hex);
    expect(bytes).not.toBeNull();
    expect(bytesToHex(bytes!)).toBe(hex);
  });
});

describe('sxp/wasmRuntime', () => {
  it('produces a valid WebAssembly 1.0 binary and executes render_frame(64, 32, 5, 10, 10) === 8192', async () => {
    const rawWasm = buildBuiltinShaderWasm();
    const wasmBytes = new Uint8Array(rawWasm.byteLength);
    wasmBytes.set(rawWasm);
    expect(WebAssembly.validate(wasmBytes)).toBe(true);

    const emittedActions: number[] = [];
    const { instance } = await WebAssembly.instantiate(wasmBytes, {
      sxp_host: {
        read_metric: () => 42,
        emit_action: (code: number) => emittedActions.push(code),
      },
    });

    const exports = instance.exports as WasmAppletExports;
    const writtenBytes = exports.render_frame(64, 32, 5, 10, 10);
    expect(writtenBytes).toBe(8192);

    // Verify RGBA output in linear memory (alpha byte === 0xff)
    const mem = new Uint8Array(exports.memory.buffer, 0, writtenBytes);
    expect(mem[3]).toBe(0xff);
    expect(mem[writtenBytes - 1]).toBe(0xff);

    exports.trigger_ping(99);
    expect(emittedActions).toEqual([99]);
  });

  it('detects WebAssembly binary magic via isWasmBytes and rejects invalid buffers', () => {
    expect(isWasmBytes(new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]))).toBe(true);
    expect(isWasmBytes(buildBuiltinShaderWasm())).toBe(true);
    expect(isWasmBytes(new Uint8Array(0))).toBe(false);
    expect(isWasmBytes(new Uint8Array([0x00, 0x61, 0x73]))).toBe(false);
    expect(isWasmBytes(utf8Encode('not a wasm module'))).toBe(false);
  });
});

describe('sxp/client', () => {
  it('tracks MutationState Idle -> Pending -> Ready on writePath in loopback', async () => {
    const client = new SxpClient();
    client.useLoopback();

    expect(client.getMetrics().lastMutation.state).toBe('Idle');

    const observed: MutationState[] = [];
    const unsub = client.subscribeState(() => {
      observed.push(client.getMetrics().lastMutation.state);
    });

    const res = await client.writePath('/actions/ping', 'hello-kintsugi');
    unsub();

    expect(res.status).toBe(Status.Ok);
    expect(res.written).toBeGreaterThan(0);
    expect(observed).toContain('Pending');
    expect(client.getMetrics().lastMutation.state).toBe('Ready');
    client.simulator.stopStreaming();
  });

  it('transitions MutationState Pending -> Unavailable on explicit peer rejection', async () => {
    const client = new SxpClient();
    client.useLoopback();

    const res = await client.writePath('/nonexistent/write/target', 'nope');
    expect(res.status).toBe(Status.NotFound);
    expect(client.getMetrics().lastMutation.state).toBe('Unavailable');
    client.simulator.stopStreaming();
  });

  it('transitions MutationState Pending -> Uncertain on post-send gateway timeout', async () => {
    const client = new SxpClient();
    client.useLoopback();

    const observed: MutationState[] = [];
    const unsub = client.subscribeState(() => {
      observed.push(client.getMetrics().lastMutation.state);
    });

    const sendSpy = vi
      .spyOn(client as unknown as { sendFrame: (...args: unknown[]) => Promise<unknown> }, 'sendFrame')
      .mockRejectedValueOnce(new SxpTimeoutError('SXP gateway timeout'));

    await expect(client.writePath('/actions/ping', 'timeout-test')).rejects.toThrow(SxpTimeoutError);
    unsub();
    sendSpy.mockRestore();

    expect(observed).toContain('Pending');
    const last = client.getMetrics().lastMutation;
    expect(last.state).toBe('Uncertain');
    expect(last.label).toBe(UNCERTAIN_MUTATION_LABEL);
    client.simulator.stopStreaming();
  });

  it('transitions attachCap to Uncertain on post-send timeout', async () => {
    const client = new SxpClient();
    client.useLoopback();

    const sendSpy = vi
      .spyOn(client as unknown as { sendFrame: (...args: unknown[]) => Promise<unknown> }, 'sendFrame')
      .mockRejectedValueOnce(new SxpTimeoutError('SXP gateway timeout'));

    await expect(client.attachCap(client.getActiveCap())).rejects.toThrow(SxpTimeoutError);
    sendSpy.mockRestore();

    expect(client.getMetrics().lastMutation.state).toBe('Uncertain');
    expect(client.getMetrics().lastMutation.label).toBe(UNCERTAIN_MUTATION_LABEL);
    client.simulator.stopStreaming();
  });

  it('increments cacheHits on repeated readPath via BLAKE3 ETag conditional read', async () => {
    const client = new SxpClient();
    client.useLoopback();

    expect(client.getMetrics().cacheHits).toBe(0);

    const first = await client.readPath('/ui/index');
    expect(first.status).toBe(Status.Ok);
    expect(first.data.byteLength).toBeGreaterThan(0);
    expect(client.getMetrics().cacheHits).toBe(0);

    const second = await client.readPath('/ui/index');
    expect(second.status).toBe(Status.Ok);
    expect(second.data).toEqual(first.data);
    expect(client.getMetrics().cacheHits).toBe(1);
    client.simulator.stopStreaming();
  });

  it('roundtrips Opcode.CapGrant and Opcode.Attach through SxpClient', async () => {
    const client = new SxpClient();
    client.useLoopback();

    const subject = new Uint8Array(32).fill(0x3c);
    const expiresAt = BigInt(Math.floor(Date.now() / 1000) + 3600);
    const grantRes = await client.requestCapGrant(
      subject,
      Rights.READ | Rights.STREAM,
      expiresAt,
      '/telemetry',
    );

    expect(grantRes.status).toBe(Status.Ok);
    expect(grantRes.token).toBeDefined();
    expect(grantRes.token?.rights).toBe(Rights.READ | Rights.STREAM);
    expect(grantRes.token?.pathPrefix).toBe('/telemetry');

    const attachRes = await client.attachCap(grantRes.token!);
    expect(attachRes.status).toBe(Status.Ok);
    expect(attachRes.pkuDomain).toBe(grantRes.token!.pkuDomain);
    expect(client.getMetrics().pkuDomain).toBe(grantRes.token!.pkuDomain);
    expect(client.getMetrics().lastMutation.state).toBe('Ready');

    const opsLogged = client.getWireLog().flatMap((e) => e.ops);
    expect(opsLogged).toContain('CapGrant');
    expect(opsLogged).toContain('Attach');
    client.simulator.stopStreaming();
  });

  it('pins and verifies a custom WASM blob via pinSwarmBlob and fetchHashBlob', async () => {
    const client = new SxpClient();
    client.useLoopback();

    const wasmBytes = buildBuiltinShaderWasm();
    const meta = await client.pinSwarmBlob('custom-applet.wasm', wasmBytes, 'application/wasm');

    expect(meta.mime).toBe('application/wasm');
    expect(meta.size).toBe(wasmBytes.byteLength);
    expect(client.getMetrics().lastMutation.state).toBe('Ready');

    const fetched = await client.fetchHashBlob(meta.digestHex);
    expect(fetched.status).toBe(Status.Ok);
    expect(fetched.verified).toBe(true);
    expect(isWasmBytes(fetched.data)).toBe(true);
    expect(fetched.data).toEqual(wasmBytes);
    client.simulator.stopStreaming();
  });
});
