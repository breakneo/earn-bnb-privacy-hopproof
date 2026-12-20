import { describe, expect, it, vi } from 'vitest';
import {
  buildSignedRoutingReport,
  canonicalJsonStringify,
  computePercentile,
  FailClosedGuard,
  FLOW_REGISTRY,
  formatWeiToEther,
  formatWeiToGwei,
  getBenchmarkableFlows,
  inspectBnbNetwork,
  isValidEvmAddress,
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
