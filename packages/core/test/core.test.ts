import { describe, expect, it, vi } from 'vitest';
import {
  buildSignedRoutingReport,
  canonicalJsonStringify,
  computePercentile,
  createGuardedEthersGetUrl,
  createGuardedFetch,
  createGuardedRpcTransport,
  FailClosedGuard,
  FLOW_REGISTRY,
  formatNumberWithCommas,
  formatWeiToEther,
  formatWeiToGwei,
  getBenchmarkableFlows,
  HopProofFailClosedError,
  inspectBnbNetwork,
  isValidEvmAddress,
  isValidNymGatewayId,
  isValidNymIprAddress,
  maskIpAddress,
  NymMixnetTransport,
  pickHealthyNymGateway,
  renderRoutingReportMarkdown,
  runFullRoutingAudit,
  summarizeFlowSamples,
  verifySignedRoutingReport,
  type HopProofTransport,
  type TransportRequest,
  type TransportResponse
} from '../src/index.js';

function createMockTransport(
  name: string,
  provenance: TransportResponse['provenance'],
  handler: (req: TransportRequest) => Promise<Partial<TransportResponse>>
): HopProofTransport & { callCount: number } {
  const transport = {
    name,
    provenance,
    callCount: 0,
    async send(req: TransportRequest): Promise<TransportResponse> {
      transport.callCount += 1;
      const partial = await handler(req);
      return {
        ok: partial.ok ?? true,
        status: partial.status ?? 200,
        bodyText: partial.bodyText ?? '{}',
        latencyMs: partial.latencyMs ?? 42,
        provenance: partial.provenance ?? provenance,
        gatewayInfo: partial.gatewayInfo ?? name,
        error: partial.error
      };
    }
  };
  return transport;
}

describe('FlowRegistry policy coverage', () => {
  it('covers BSC Testnet, opBNB Testnet, Greenfield Testnet, Echo IP, and Policy Trap', () => {
    const domains = new Set(FLOW_REGISTRY.map((f) => f.domain));
    expect(domains.has('bsc-testnet')).toBe(true);
    expect(domains.has('opbnb-testnet')).toBe(true);
    expect(domains.has('greenfield-testnet')).toBe(true);
    expect(domains.has('verification')).toBe(true);
    expect(domains.has('policy-trap')).toBe(true);
    expect(getBenchmarkableFlows().length).toBeGreaterThanOrEqual(6);
  });

  it('never permits baseline benchmark exception on eth_sendRawTransaction or blocked telemetry', () => {
    const rawTx = FLOW_REGISTRY.find((f) => f.id === 'bsc-eth-send-raw-tx');
    const trap = FLOW_REGISTRY.find((f) => f.id === 'blocked-telemetry-leak');
    expect(rawTx?.policy).toBe('MIXNET_REQUIRED');
    expect(rawTx?.allowBaselineBenchmark).toBe(false);
    expect(trap?.policy).toBe('BLOCKED_BY_POLICY');
    expect(trap?.allowBaselineBenchmark).toBe(false);
  });
});

describe('FailClosedGuard zero-leak invariants', () => {
  it('hard-blocks unknown flows and BLOCKED_BY_POLICY flows with zero transport calls', async () => {
    const mix = createMockTransport('mix', 'LIVE_MIXNET', async () => ({}));
    const base = createMockTransport('base', 'CLEARNET_BASELINE', async () => ({}));
    const guard = new FailClosedGuard({
      mixnetTransport: mix,
      baselineTransport: base
    });

    const unknown = await guard.execute({
      flowId: 'non-existent-flow',
      mode: 'mixnet'
    });
    expect(unknown.allowed).toBe(false);
    expect(unknown.decision).toBe('POLICY_DENIED');

    const blocked = await guard.execute({
      flowId: 'blocked-telemetry-leak',
      mode: 'baseline_audit'
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.decision).toBe('POLICY_DENIED');

    expect(mix.callCount).toBe(0);
    expect(base.callCount).toBe(0);
  });

  it('refuses clearnet baseline mode on bsc-eth-send-raw-tx', async () => {
    const mix = createMockTransport('mix', 'LIVE_MIXNET', async () => ({}));
    const base = createMockTransport('base', 'CLEARNET_BASELINE', async () => ({}));
    const guard = new FailClosedGuard({
      mixnetTransport: mix,
      baselineTransport: base
    });

    const res = await guard.execute({
      flowId: 'bsc-eth-send-raw-tx',
      mode: 'baseline_audit'
    });
    expect(res.allowed).toBe(false);
    expect(res.decision).toBe('FAIL_CLOSED_BLOCKED');
    expect(base.callCount).toBe(0);
    expect(mix.callCount).toBe(0);
  });

  it('never falls back to clearnet when Nym Mixnet fails or throws', async () => {
    const mix = createMockTransport('mix', 'MIXNET_UNAVAILABLE', async () => ({
      ok: false,
      status: 0,
      error: 'gateway unreachable'
    }));
    const base = createMockTransport('base', 'CLEARNET_BASELINE', async () => ({
      ok: true,
      status: 200
    }));
    const guard = new FailClosedGuard({
      mixnetTransport: mix,
      baselineTransport: base,
      maxRetriesBeforeOpen: 1
    });

    const res = await guard.execute({
      flowId: 'bsc-eth-get-balance',
      mode: 'mixnet'
    });

    expect(res.allowed).toBe(false);
    expect(res.decision).toBe('FAIL_CLOSED_BLOCKED');
    expect(res.provenance).toBe('MIXNET_UNAVAILABLE');
    expect(res.circuitState).toBe('CIRCUIT_OPEN_FAIL_CLOSED');
    expect(mix.callCount).toBe(2); // initial + 1 retry
    expect(base.callCount).toBe(0); // ZERO clearnet leak
  });

  it('trips CIRCUIT_OPEN_FAIL_CLOSED immediately when exit IP collides with direct IP', async () => {
    const mix = createMockTransport('mix', 'LIVE_MIXNET', async () => ({
      ok: true,
      status: 200,
      bodyText: JSON.stringify({ ip: '203.0.113.10' })
    }));
    const base = createMockTransport('base', 'CLEARNET_BASELINE', async () => ({}));
    const guard = new FailClosedGuard({
      mixnetTransport: mix,
      baselineTransport: base
    });

    const res = await guard.execute({
      flowId: 'echo-ip-mixnet',
      mode: 'mixnet',
      observedDirectIp: '203.0.113.10'
    });

    expect(res.allowed).toBe(false);
    expect(res.decision).toBe('FAIL_CLOSED_BLOCKED');
    expect(res.circuitState).toBe('CIRCUIT_OPEN_FAIL_CLOSED');
    expect(base.callCount).toBe(0);
  });

  it('passes all 4 chaos drills with 0 clearnet leaks', async () => {
    const mix = createMockTransport('mix', 'LIVE_MIXNET', async () => ({}));
    const base = createMockTransport('base', 'CLEARNET_BASELINE', async () => ({}));
    const guard = new FailClosedGuard({
      mixnetTransport: mix,
      baselineTransport: base
    });

    for (const scenario of [
      'gateway_down',
      'timeout',
      'dns_leak_attempt',
      'invalid_exit_ip'
    ] as const) {
      const drill = await guard.runChaosDrill(scenario);
      expect(drill.blocked).toBe(true);
      expect(drill.decision).toBe('FAIL_CLOSED_BLOCKED');
      expect(drill.circuitStateAfter).toBe('CIRCUIT_OPEN_FAIL_CLOSED');
      expect(drill.clearnetLeaks).toBe(0);
    }
    expect(base.callCount).toBe(0);
  });
});

describe('ReportBuilder percentiles, SHA-256 signing & verification', () => {
  it('computes P50 and P95 accurately on unsorted arrays', () => {
    const values = [900, 120, 450, 210, 300, 1500, 180, 260, 410, 380];
    // Sorted: [120, 180, 210, 260, 300, 380, 410, 450, 900, 1500]
    expect(computePercentile(values, 50)).toBe(300);
    expect(computePercentile(values, 95)).toBe(1500);
    expect(computePercentile([], 50)).toBe(0);
  });

  it('produces deterministic canonical JSON independent of key order', () => {
    expect(canonicalJsonStringify({ b: 1, a: { d: 2, c: 3 } })).toBe(
      canonicalJsonStringify({ a: { c: 3, d: 2 }, b: 1 })
    );
  });

  it('signs and verifies a full audit report and detects tampering', async () => {
    const mix = createMockTransport('mix', 'LIVE_MIXNET', async (req) => {
      if (req.url.includes('ipify')) {
        return { ok: true, status: 200, bodyText: '{"ip":"198.51.100.77"}', latencyMs: 640 };
      }
      return { ok: true, status: 200, bodyText: '{"jsonrpc":"2.0","id":1,"result":"0x1"}', latencyMs: 520 };
    });
    const base = createMockTransport('base', 'CLEARNET_BASELINE', async (req) => {
      if (req.url.includes('ipify')) {
        return { ok: true, status: 200, bodyText: '{"ip":"203.0.113.5"}', latencyMs: 110 };
      }
      return { ok: true, status: 200, bodyText: '{"jsonrpc":"2.0","id":1,"result":"0x1"}', latencyMs: 140 };
    });

    const guard = new FailClosedGuard({
      mixnetTransport: mix,
      baselineTransport: base
    });

    const report = await runFullRoutingAudit({
      guard,
      runtime: 'node',
      attemptLiveMixnet: true,
      samplesPerFlow: 2
    });

    const verified = await verifySignedRoutingReport(report);
    expect(verified.valid).toBe(true);
    expect(report.integrity.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(report.payload.echoIp.ipSeparated).toBe(true);
    expect(report.payload.failClosedVerification.allBlocked).toBe(true);
    expect(report.payload.failClosedVerification.totalClearnetLeaks).toBe(0);

    const md = renderRoutingReportMarkdown(report);
    expect(md).toContain('# HopProof Verifiable Routing Audit Report');
    expect(md).toContain(report.integrity.sha256);
    expect(md).toContain('198.51.100.77');

    // Tamper check
    const tampered = structuredClone(report);
    tampered.payload.echoIp.directIp = '1.1.1.1';
    const tamperedVerify = await verifySignedRoutingReport(tampered);
    expect(tamperedVerify.valid).toBe(false);

    // Unexpected top-level key injection check
    const injected = { ...structuredClone(report), note: 'FAKE_APPROVAL' };
    const injectedVerify = await verifySignedRoutingReport(
      injected as unknown as typeof report
    );
    expect(injectedVerify.valid).toBe(false);
    expect(injectedVerify.unexpectedTopLevelKeys).toEqual(['note']);
  });

  it('summarizes partial failures accurately', () => {
    const flow = FLOW_REGISTRY[2];
    const summary = summarizeFlowSamples(flow, [
      { flowId: flow.id, mode: 'baseline_audit', provenance: 'CLEARNET_BASELINE', ok: true, status: 200, latencyMs: 120 },
      { flowId: flow.id, mode: 'baseline_audit', provenance: 'CLEARNET_BASELINE', ok: false, status: 503, latencyMs: 500, error: 'HTTP 503' }
    ]);
    expect(summary.successRate).toBe(50);
    expect(summary.lastError).toBe('HTTP 503');
  });
});

describe('BNB Inspector helpers', () => {
  it('formats wei to tBNB and gwei accurately using BigInt', () => {
    expect(formatWeiToEther('0xde0b6b3a7640000', 4)).toBe('1.0000');
    expect(formatWeiToGwei('0x3b9aca00')).toBe('1.00');
    expect(isValidEvmAddress('0x000000000000000000000000000000000000dEaD')).toBe(true);
    expect(isValidEvmAddress('0x123')).toBe(false);
  });

  it('queries BSC Testnet RPC via FailClosedGuard', async () => {
    const handler = vi.fn(async (req: TransportRequest) => {
      const body = JSON.parse(req.body ?? '{}') as { method: string };
      const map: Record<string, string> = {
        eth_chainId: '0x61',
        eth_blockNumber: '0x10',
        eth_gasPrice: '0x3b9aca00',
        eth_getBalance: '0xde0b6b3a7640000'
      };
      return {
        ok: true,
        status: 200,
        bodyText: JSON.stringify({ jsonrpc: '2.0', id: 1, result: map[body.method] }),
        latencyMs: 85
      };
    });
    const guard = new FailClosedGuard({
      mixnetTransport: createMockTransport('mix', 'LIVE_MIXNET', handler),
      baselineTransport: createMockTransport('base', 'CLEARNET_BASELINE', handler)
    });

    const result = await inspectBnbNetwork({
      guard,
      network: 'bsc-testnet',
      mode: 'baseline_audit'
    });
    expect(result.chainIdDecimal).toBe(97);
    expect(result.blockNumber).toBe(16);
    expect(result.gasPriceGwei).toBe('1.00');
    expect(result.balanceTbnb).toBe('1.000000');
    expect(result.provenance).toBe('CLEARNET_BASELINE');

    const rep = await buildSignedRoutingReport({
      schemaVersion: '1.0.0',
      tool: 'HopProof',
      generatedAt: '2026-12-20T00:00:00.000Z',
      environment: {
        runtime: 'node',
        nymSdkPackage: '@nymproject/mix-fetch@3.1.2',
        nymStatus: 'NOT_ATTEMPTED',
        nymDetail: 'unit test'
      },
      trafficCoverage: {
        totalFlows: 0,
        mixnetRequiredCount: 0,
        baselineAuditOnlyCount: 0,
        blockedByPolicyCount: 0,
        flows: []
      },
      echoIp: {
        directIp: null,
        directLatencyMs: null,
        directProvenance: 'CLEARNET_BASELINE',
        mixnetExitIp: null,
        mixnetLatencyMs: null,
        mixnetProvenance: 'MIXNET_UNAVAILABLE',
        ipSeparated: null,
        note: ''
      },
      failClosedVerification: {
        totalDrills: 0,
        allBlocked: true,
        totalClearnetLeaks: 0,
        drills: []
      },
      latencyBenchmarks: []
    });
    expect(rep.integrity.sha256).toHaveLength(64);
  });
});

describe('GatewayPicker & NymMixnetTransport validation', () => {
  const sampleDirectoryPayload = {
    nodes: {
      data: [
        {
          node_id: 10,
          ed25519_identity_pubkey: 'CRrLDzZi88zFDUg7sAyw3KYr4K3yKudEY5byLyh2NZ3x',
          ip_addresses: ['169.58.55.94'],
          role: 'EntryGateway',
          performance: '0.99',
          entry: { hostname: 'gw-a.example.org', ws_port: 9000, wss_port: 9001 }
        },
        {
          node_id: 11,
          ed25519_identity_pubkey: '4WgKhJdmUffz4e1o1ftVAGS3HnG56LiNAxA9dmaekrVd',
          ip_addresses: ['195.58.137.160'],
          role: 'EntryGateway',
          performance: '1.00',
          entry: { hostname: 'gw-b.example.org', ws_port: 9000, wss_port: 9001 }
        },
        {
          node_id: 12,
          ed25519_identity_pubkey: '5oQ4LA7Mm1VJ6nJ8nzi6PqXRZo4GyzgGxcZjq4QxcCaS',
          ip_addresses: ['185.100.84.207'],
          role: 'Inactive',
          performance: '0.40',
          entry: { hostname: 'gw-low.example.org', ws_port: 9000, wss_port: 9001 }
        }
      ]
    }
  };

  function makeMockFetch(payload: unknown): typeof fetch {
    return vi.fn(async () =>
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    ) as unknown as typeof fetch;
  }

  it('validates Base58 Nym gateway keys and IPR addresses accurately', () => {
    expect(isValidNymGatewayId('CRrLDzZi88zFDUg7sAyw3KYr4K3yKudEY5byLyh2NZ3x')).toBe(true);
    expect(isValidNymGatewayId('not-a-valid-key!')).toBe(false);
    expect(isValidNymGatewayId('0OIl12345678901234567890123456789012345')).toBe(false);

    expect(
      isValidNymIprAddress(
        '5kgHVaHnL8tDADqDgGZ2wwnv7KD43Nz1EvSdjWTBDJEx.By7tKQa413CEbVgLyVZAhC7Sa5WVURrEEJsszTb4G65P@7H8bYT1UrEgtT4ch7hG1sjUAH72zCYqhcbeQyXjWuiW1'
      )
    ).toBe(true);
    expect(isValidNymIprAddress('invalid-ipr')).toBe(false);
  });

  it('prefers reachable WSS:9001 gateways when TLS port 9001 succeeds', async () => {
    const picker = await pickHealthyNymGateway({
      tlsMode: 'auto',
      fetchFn: makeMockFetch(sampleDirectoryPayload),
      probeWsFn: async (url) => {
        if (url === 'wss://gw-b.example.org:9001/') {
          return { ok: true, rttMs: 220, protocolVersion: 6 };
        }
        if (url === 'wss://gw-a.example.org:9001/') {
          return { ok: true, rttMs: 140, protocolVersion: 6 };
        }
        return { ok: false, rttMs: 500, protocolVersion: null, error: 'close(1002)' };
      }
    });

    expect(picker.totalDirectoryNodes).toBe(3);
    expect(picker.eligibleNodes).toBe(2);
    expect(picker.wssReachableCount).toBe(2);
    expect(picker.wsReachableCount).toBe(0);
    expect(picker.recommendedTransportMode).toBe('wss-9001');
    expect(picker.recommended?.identityKey).toBe(
      'CRrLDzZi88zFDUg7sAyw3KYr4K3yKudEY5byLyh2NZ3x'
    );
  });

  it('falls back to live Nym WS:9000 entry gateway when WSS:9001 is blocked in auto mode', async () => {
    const picker = await pickHealthyNymGateway({
      tlsMode: 'auto',
      allowWsFallback: true,
      fetchFn: makeMockFetch(sampleDirectoryPayload),
      probeWsFn: async (url) => {
        if (url.startsWith('wss://')) {
          return { ok: false, rttMs: 300, protocolVersion: null, error: 'close(1002)' };
        }
        if (url === 'ws://195.58.137.160:9000/') {
          return { ok: true, rttMs: 180, protocolVersion: 6 };
        }
        return { ok: true, rttMs: 320, protocolVersion: 6 };
      }
    });

    expect(picker.wssReachableCount).toBe(0);
    expect(picker.wsReachableCount).toBe(2);
    expect(picker.recommendedTransportMode).toBe('ws-9000');
    expect(picker.recommended?.identityKey).toBe(
      '4WgKhJdmUffz4e1o1ftVAGS3HnG56LiNAxA9dmaekrVd'
    );
  });

  it('fails closed in strict wss mode when WSS:9001 is unreachable', async () => {
    const probeWsFn = vi.fn(async () => ({
      ok: false,
      rttMs: 250,
      protocolVersion: null,
      error: 'close(1002)'
    }));
    const picker = await pickHealthyNymGateway({
      tlsMode: 'wss',
      fetchFn: makeMockFetch(sampleDirectoryPayload),
      probeWsFn
    });

    expect(picker.recommended).toBeNull();
    expect(picker.recommendedTransportMode).toBe('none');
    expect(picker.wsReachableCount).toBe(0);
    for (const [url] of probeWsFn.mock.calls as unknown as Array<[string]>) {
      expect(url.startsWith('wss://')).toBe(true);
    }
  });

  it('rejects malformed preferredGateway or preferredIpr in NymMixnetTransport fail-closed', async () => {
    const badGw = new NymMixnetTransport({ preferredGateway: 'bad!!key' });
    const gwStatus = await badGw.connect(2000);
    expect(gwStatus.connected).toBe(false);
    expect(gwStatus.status).toBe('UNAVAILABLE_FAIL_CLOSED');
    expect(gwStatus.detail).toContain('Invalid preferredGateway');

    const badIpr = new NymMixnetTransport({ preferredIpr: 'not-an-ipr' });
    const iprStatus = await badIpr.connect(2000);
    expect(iprStatus.connected).toBe(false);
    expect(iprStatus.status).toBe('UNAVAILABLE_FAIL_CLOSED');
    expect(iprStatus.detail).toContain('Invalid preferredIpr');
  });

  it('records both CLEARNET_BASELINE and LIVE_MIXNET rows when separated, and trips on exit IP collision', async () => {
    const mixOk = createMockTransport('mix', 'LIVE_MIXNET', async (req) => {
      if (req.url.includes('ipify')) {
        return { ok: true, status: 200, bodyText: '{"ip":"194.29.186.186"}', latencyMs: 890 };
      }
      return { ok: true, status: 200, bodyText: '{"jsonrpc":"2.0","id":1,"result":"0x1"}', latencyMs: 920 };
    });
    const base = createMockTransport('base', 'CLEARNET_BASELINE', async (req) => {
      if (req.url.includes('ipify')) {
        return { ok: true, status: 200, bodyText: '{"ip":"56.10.150.108"}', latencyMs: 120 };
      }
      return { ok: true, status: 200, bodyText: '{"jsonrpc":"2.0","id":1,"result":"0x1"}', latencyMs: 180 };
    });

    const guard = new FailClosedGuard({ mixnetTransport: mixOk, baselineTransport: base });
    const report = await runFullRoutingAudit({
      guard,
      runtime: 'node',
      attemptLiveMixnet: true,
      samplesPerFlow: 2
    });

    expect(report.payload.echoIp.ipSeparated).toBe(true);
    expect(report.payload.latencyBenchmarks.filter((b) => b.provenance === 'LIVE_MIXNET').length).toBeGreaterThanOrEqual(7);
    expect(report.payload.latencyBenchmarks.filter((b) => b.provenance === 'CLEARNET_BASELINE').length).toBeGreaterThanOrEqual(7);

    // Collision scenario: Mixnet returns same IP as direct baseline -> must block!
    const mixColliding = createMockTransport('mix-bad', 'LIVE_MIXNET', async () => ({
      ok: true,
      status: 200,
      bodyText: '{"ip":"56.10.150.108"}',
      latencyMs: 500
    }));
    const guardCollide = new FailClosedGuard({ mixnetTransport: mixColliding, baselineTransport: base });
    const collideReport = await runFullRoutingAudit({
      guard: guardCollide,
      runtime: 'node',
      attemptLiveMixnet: true,
      samplesPerFlow: 1
    });

    expect(collideReport.payload.echoIp.mixnetExitIp).toBeNull();
    expect(collideReport.payload.echoIp.ipSeparated).toBeNull();
    expect(collideReport.payload.environment.nymStatus).toBe('UNAVAILABLE_FAIL_CLOSED');
  });
});

describe('R2 hardening: monotonic drill counters, sub-0.01 Gwei, AbortSignal & IP redaction', () => {
  it('maintains monotonic guard.getStats().blockedCount across single drill, run-all, and resetCircuit', async () => {
    const mix = createMockTransport('mix', 'LIVE_MIXNET', async () => ({}));
    const base = createMockTransport('base', 'CLEARNET_BASELINE', async () => ({}));
    const guard = new FailClosedGuard({
      mixnetTransport: mix,
      baselineTransport: base
    });

    expect(guard.getStats().blockedCount).toBe(0);
    expect(guard.getCircuitState()).toBe('MIXNET_HEALTHY');

    // Retryable drill increments blockedCount by 2 (DEGRADED_RETRYING -> CIRCUIT_OPEN_FAIL_CLOSED)
    const first = await guard.runChaosDrill('gateway_down');
    expect(first.blocked).toBe(true);
    expect(guard.getCircuitState()).toBe('CIRCUIT_OPEN_FAIL_CLOSED');
    const afterFirst = guard.getStats().blockedCount;
    expect(afterFirst).toBe(2);

    // Running all 4 drills strictly increases blockedCount and ends CIRCUIT_OPEN_FAIL_CLOSED
    for (const s of ['gateway_down', 'timeout', 'dns_leak_attempt', 'invalid_exit_ip'] as const) {
      await guard.runChaosDrill(s);
    }
    const afterAll = guard.getStats().blockedCount;
    expect(afterAll).toBeGreaterThan(afterFirst);
    expect(guard.getCircuitState()).toBe('CIRCUIT_OPEN_FAIL_CLOSED');

    // Reset circuit returns state to MIXNET_HEALTHY without regressing historical block count
    guard.resetCircuit();
    expect(guard.getCircuitState()).toBe('MIXNET_HEALTHY');
    expect(guard.getStats().blockedCount).toBe(afterAll);
    expect(guard.getStats().clearnetLeakCount).toBe(0);
  });

  it('formats ultra-low opBNB gas prices and comma-grouped balances accurately', () => {
    expect(formatWeiToGwei('0x0')).toBe('0.00');
    expect(formatWeiToGwei('0x3b9aca00')).toBe('1.00');
    expect(formatWeiToGwei('0x5f5e100')).toBe('0.10');
    // 1,000,000 wei = 0.001 Gwei (opBNB typical L2 gas)
    expect(formatWeiToGwei('0xf4240')).toBe('0.001');
    // 10,000 wei = 0.00001 Gwei
    expect(formatWeiToGwei('0x2710')).toBe('0.00001');
    // 100 wei = < 0.000001 Gwei
    expect(formatWeiToGwei('0x64')).toBe('< 0.000001');

    expect(formatNumberWithCommas('56879.194575')).toBe('56,879.194575');
    expect(formatNumberWithCommas('1.128930')).toBe('1.128930');
    expect(formatNumberWithCommas('1234567')).toBe('1,234,567');
  });

  it('aborts in-flight BNB Inspector queries cleanly via AbortSignal without incrementing blockedCount', async () => {
    const slowMix = createMockTransport('slow-mix', 'LIVE_MIXNET', async (req) => {
      return await new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve({ ok: true, status: 200, bodyText: '{}' }), 5000);
        req.signal?.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            const e = new Error('Aborted');
            e.name = 'AbortError';
            reject(e);
          },
          { once: true }
        );
      });
    });
    const base = createMockTransport('base', 'CLEARNET_BASELINE', async () => ({}));
    const guard = new FailClosedGuard({ mixnetTransport: slowMix, baselineTransport: base });

    const controller = new AbortController();
    const stages: string[] = [];
    const promise = inspectBnbNetwork({
      guard,
      network: 'opbnb-testnet',
      mode: 'mixnet',
      signal: controller.signal,
      onStage: (s) => stages.push(s)
    });

    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    expect(stages.length).toBeGreaterThan(0);
    expect(guard.getStats().blockedCount).toBe(0);
    expect(base.callCount).toBe(0);
  });

  it('masks direct IP when redactDirectIp is true while preserving ipSeparated and valid SHA-256', async () => {
    expect(maskIpAddress('56.10.150.108')).toBe('56.10.x.x');
    expect(maskIpAddress('2001:db8:85a3::8a2e')).toBe('2001:db8::redacted');

    const mix = createMockTransport('mix', 'LIVE_MIXNET', async (req) => {
      if (req.url.includes('ipify')) {
        return { ok: true, status: 200, bodyText: '{"ip":"194.29.186.186"}', latencyMs: 600 };
      }
      return { ok: true, status: 200, bodyText: '{"jsonrpc":"2.0","id":1,"result":"0x1"}', latencyMs: 500 };
    });
    const base = createMockTransport('base', 'CLEARNET_BASELINE', async (req) => {
      if (req.url.includes('ipify')) {
        return { ok: true, status: 200, bodyText: '{"ip":"56.10.150.108"}', latencyMs: 100 };
      }
      return { ok: true, status: 200, bodyText: '{"jsonrpc":"2.0","id":1,"result":"0x1"}', latencyMs: 120 };
    });

    const guard = new FailClosedGuard({ mixnetTransport: mix, baselineTransport: base });
    const report = await runFullRoutingAudit({
      guard,
      runtime: 'node',
      attemptLiveMixnet: true,
      samplesPerFlow: 1,
      redactDirectIp: true
    });

    expect(report.payload.echoIp.directIp).toBe('56.10.x.x');
    expect(report.payload.echoIp.mixnetExitIp).toBe('194.29.186.186');
    expect(report.payload.echoIp.ipSeparated).toBe(true);
    expect(report.payload.echoIp.note).not.toContain('56.10.150.108');

    const verified = await verifySignedRoutingReport(report);
    expect(verified.valid).toBe(true);
  });
});

describe('Drop-in Guard adapters (viem / ethers v6 / standard fetch)', () => {
  it('routes viem EIP-1193 custom({ request }) calls over Mixnet and returns JSON-RPC results', async () => {
    const mix = createMockTransport('mix', 'LIVE_MIXNET', async (req) => {
      const payload = JSON.parse(req.body ?? '{}') as { method: string; id: number };
      expect(req.url).toContain('bnbchain.org');
      return {
        ok: true,
        status: 200,
        bodyText: JSON.stringify({ jsonrpc: '2.0', id: payload.id, result: '0x2a' }),
        latencyMs: 320
      };
    });
    const base = createMockTransport('base', 'CLEARNET_BASELINE', async () => ({}));
    const guard = new FailClosedGuard({ mixnetTransport: mix, baselineTransport: base });

    const transport = createGuardedRpcTransport({ guard, network: 'bsc-testnet' });
    const blockHex = await transport.request({ method: 'eth_blockNumber', params: [] });

    expect(blockHex).toBe('0x2a');
    expect(mix.callCount).toBe(1);
    expect(base.callCount).toBe(0);
  });

  it('fails closed with HopProofFailClosedError and 0 clearnet fallback when Mixnet is unreachable', async () => {
    const mix = createMockTransport('mix', 'MIXNET_UNAVAILABLE', async () => ({
      ok: false,
      status: 0,
      error: 'gateway disconnected'
    }));
    const base = createMockTransport('base', 'CLEARNET_BASELINE', async () => ({
      ok: true,
      status: 200,
      bodyText: JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0x99' })
    }));
    const guard = new FailClosedGuard({
      mixnetTransport: mix,
      baselineTransport: base,
      maxRetriesBeforeOpen: 1
    });

    const transport = createGuardedRpcTransport({ guard });
    await expect(
      transport.request({ method: 'eth_sendRawTransaction', params: ['0xdeadbeef'] })
    ).rejects.toThrow(HopProofFailClosedError);

    expect(base.callCount).toBe(0);
    expect(guard.getCircuitState()).toBe('CIRCUIT_OPEN_FAIL_CLOSED');
  });

  it('never permits baseline_audit downgrade on eth_sendRawTransaction even if flowId override is passed', async () => {
    const mix = createMockTransport('mix', 'LIVE_MIXNET', async () => ({}));
    const base = createMockTransport('base', 'CLEARNET_BASELINE', async () => ({}));
    const guard = new FailClosedGuard({ mixnetTransport: mix, baselineTransport: base });

    const transport = createGuardedRpcTransport({
      guard,
      mode: 'baseline_audit',
      flowId: 'bsc-eth-get-balance'
    });
    await expect(
      transport.request({ method: 'eth_sendRawTransaction', params: ['0x01'] })
    ).rejects.toThrow(HopProofFailClosedError);

    const guardedFetch = createGuardedFetch({
      guard,
      mode: 'baseline_audit',
      flowId: 'bsc-eth-get-balance'
    });
    await expect(
      guardedFetch('https://data-seed-prebsc-1-s1.bnbchain.org:8545', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'eth_sendRawTransaction',
          params: ['0x01']
        })
      })
    ).rejects.toThrow(HopProofFailClosedError);

    expect(mix.callCount).toBe(0);
    expect(base.callCount).toBe(0);
  });

  it('propagates JSON-RPC error code and message from guarded RPC transport', async () => {
    const mix = createMockTransport('mix', 'LIVE_MIXNET', async () => ({
      ok: true,
      status: 200,
      bodyText: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        error: { code: -32000, message: 'execution reverted' }
      })
    }));
    const base = createMockTransport('base', 'CLEARNET_BASELINE', async () => ({}));
    const guard = new FailClosedGuard({ mixnetTransport: mix, baselineTransport: base });

    const transport = createGuardedRpcTransport({ guard, network: 'opbnb-testnet' });
    await expect(
      transport.request({ method: 'eth_call', params: [{ to: '0x000000000000000000000000000000000000dEaD' }, 'latest'] })
    ).rejects.toMatchObject({ message: 'execution reverted', code: -32000 });
    expect(base.callCount).toBe(0);
  });

  it('supports standard fetch with HopProof provenance headers and hard-blocks policy traps', async () => {
    const mix = createMockTransport('mix', 'LIVE_MIXNET', async () => ({
      ok: true,
      status: 200,
      bodyText: JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0x61' })
    }));
    const base = createMockTransport('base', 'CLEARNET_BASELINE', async () => ({}));
    const guard = new FailClosedGuard({ mixnetTransport: mix, baselineTransport: base });

    const guardedFetch = createGuardedFetch({ guard });
    const res = await guardedFetch('https://data-seed-prebsc-1-s1.bnbchain.org:8545', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] })
    });

    expect(res.ok).toBe(true);
    expect(res.headers.get('x-hopproof-provenance')).toBe('LIVE_MIXNET');
    expect(await res.json()).toEqual({ jsonrpc: '2.0', id: 1, result: '0x61' });

    await expect(
      guardedFetch('https://telemetry.invalid.local/collect', { method: 'POST', body: '{}' })
    ).rejects.toThrow(HopProofFailClosedError);
    expect(mix.callCount).toBe(1);
    expect(base.callCount).toBe(0);
  });

  it('adapts ethers v6 FetchRequest.getUrlFunc (Uint8Array body + GetUrlResponse) with fail-closed semantics', async () => {
    const mix = createMockTransport('mix', 'LIVE_MIXNET', async (req) => {
      const parsed = JSON.parse(req.body ?? '{}') as { method: string; id: number };
      expect(parsed.method).toBe('eth_blockNumber');
      return {
        ok: true,
        status: 200,
        bodyText: JSON.stringify({ jsonrpc: '2.0', id: parsed.id, result: '0x1234' })
      };
    });
    const base = createMockTransport('base', 'CLEARNET_BASELINE', async () => ({}));
    const guard = new FailClosedGuard({ mixnetTransport: mix, baselineTransport: base });

    const getUrl = createGuardedEthersGetUrl({ guard });
    const ethersRes = await getUrl({
      url: 'https://data-seed-prebsc-1-s1.bnbchain.org:8545',
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: new TextEncoder().encode(
        JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'eth_blockNumber', params: [] })
      )
    });

    expect(ethersRes.statusCode).toBe(200);
    expect(ethersRes.headers['x-hopproof-provenance']).toBe('LIVE_MIXNET');
    const decoded = JSON.parse(new TextDecoder().decode(ethersRes.body)) as { result: string };
    expect(decoded.result).toBe('0x1234');
    expect(base.callCount).toBe(0);

    // Fail-closed when guard has an active fault
    guard.setActiveFault('gateway_down');
    await expect(
      getUrl({
        url: 'https://data-seed-prebsc-1-s1.bnbchain.org:8545',
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: new TextEncoder().encode(
          JSON.stringify({ jsonrpc: '2.0', id: 8, method: 'eth_blockNumber', params: [] })
        )
      })
    ).rejects.toThrow(HopProofFailClosedError);
    expect(base.callCount).toBe(0);
  });
});
