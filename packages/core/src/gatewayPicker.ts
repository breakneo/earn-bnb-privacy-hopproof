export type NymTlsMode = 'auto' | 'wss' | 'ws';
export type NymGatewayTransportMode = 'wss-9001' | 'ws-9000' | 'none';

export const NYM_ENTRY_GATEWAYS_API =
  'https://validator.nymtech.net/api/v2/unstable/nym-nodes/skimmed/entry-gateways?page=0';

export const NYM_DESCRIBED_NODES_API =
  'https://validator.nymtech.net/api/v2/nym-nodes/described?page=0';

const BASE58_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,50}$/;
const NYM_ADDRESS_REGEX =
  /^[1-9A-HJ-NP-Za-km-z]{32,50}\.[1-9A-HJ-NP-Za-km-z]{32,50}@[1-9A-HJ-NP-Za-km-z]{32,50}$/;

export function isValidNymGatewayId(value: string): boolean {
  return BASE58_REGEX.test(value.trim());
}

export function isValidNymIprAddress(value: string): boolean {
  return NYM_ADDRESS_REGEX.test(value.trim());
}

export interface RawNymSkimmedNode {
  node_id: number;
  ed25519_identity_pubkey: string;
  ip_addresses?: string[];
  role?: string;
  performance?: string;
  supported_roles?: {
    mixnode?: boolean;
    entry?: boolean;
    exit_nr?: boolean;
    exit_ipr?: boolean;
  };
  entry?: {
    hostname?: string | null;
    ws_port?: number;
    wss_port?: number | null;
  } | null;
}

export interface NymGatewayCandidate {
  identityKey: string;
  nodeId: number;
  role: string;
  performance: number;
  hostname: string | null;
  ipAddress: string | null;
  wsPort: number;
  wssPort: number | null;
  wssUrl: string | null;
  wsUrl: string | null;
  reachable: boolean;
  protocol: 'wss' | 'ws' | 'none';
  protocolVersion: number | null;
  rttMs: number | null;
  error?: string;
}

export interface GatewayProbeResult {
  ok: boolean;
  rttMs: number;
  protocolVersion: number | null;
  error?: string;
}

export interface PickGatewayOptions {
  tlsMode?: NymTlsMode;
  allowWsFallback?: boolean;
  minPerformance?: number;
  maxCandidates?: number;
  probeTimeoutMs?: number;
  preferredGateway?: string;
  fetchFn?: typeof fetch;
  probeWsFn?: (url: string, timeoutMs: number) => Promise<GatewayProbeResult>;
}

export interface GatewayPickerReport {
  totalDirectoryNodes: number;
  eligibleNodes: number;
  probedCount: number;
  wssReachableCount: number;
  wsReachableCount: number;
  allowWsFallback: boolean;
  recommended: NymGatewayCandidate | null;
  recommendedTransportMode: NymGatewayTransportMode;
  candidates: NymGatewayCandidate[];
  diagnosticNote: string;
}

/**
 * Returns true if the current runtime permits plain `ws://` WebSocket connections
 * to Nym entry gateways (port 9000).
 * - Node.js CLI: true (no browser Mixed Content restriction).
 * - Browser on `http://localhost` / `http://127.0.0.1`: true.
 * - Browser on `https://`: false (Mixed Content blocks `ws://` from HTTPS origins).
 */
export function isPlainWsAllowedInRuntime(): boolean {
  if (typeof globalThis.window === 'undefined') {
    return true;
  }
  const protocol = globalThis.window.location?.protocol;
  return protocol !== 'https:';
}

export function extractSkimmedNodes(payload: unknown): RawNymSkimmedNode[] {
  if (!payload || typeof payload !== 'object') return [];
  const obj = payload as Record<string, unknown>;
  const nested = obj.nodes as Record<string, unknown> | undefined;
  const arr = nested?.data ?? obj.data ?? (Array.isArray(payload) ? payload : []);
  return Array.isArray(arr) ? (arr as RawNymSkimmedNode[]) : [];
}

/**
 * Probes a single Nym entry gateway WebSocket URL with the standard
 * `{"type":"supportedProtocol"}` handshake request.
 */
export async function defaultProbeGatewayWs(
  url: string,
  timeoutMs = 3500
): Promise<GatewayProbeResult> {
  if (typeof globalThis.WebSocket === 'undefined') {
    return {
      ok: false,
      rttMs: 0,
      protocolVersion: null,
      error: 'WebSocket API unavailable in this runtime'
    };
  }

  return new Promise<GatewayProbeResult>((resolve) => {
    const t0 = performance.now();
    let settled = false;
    const finish = (result: GatewayProbeResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const timer = setTimeout(() => {
      try {
        ws?.close();
      } catch {
        // ignore close error
      }
      finish({
        ok: false,
        rttMs: Math.round(performance.now() - t0),
        protocolVersion: null,
        error: `timeout after ${timeoutMs}ms`
      });
    }, timeoutMs);

    let ws: WebSocket | null = null;
    try {
      ws = new globalThis.WebSocket(url);
      ws.addEventListener('open', () => {
        try {
          ws?.send(JSON.stringify({ type: 'supportedProtocol' }));
        } catch (err) {
          clearTimeout(timer);
          finish({
            ok: false,
            rttMs: Math.round(performance.now() - t0),
            protocolVersion: null,
            error: err instanceof Error ? err.message : String(err)
          });
        }
      });

      ws.addEventListener('message', (event) => {
        clearTimeout(timer);
        const rttMs = Math.round(performance.now() - t0);
        let version: number | null = null;
        try {
          const parsed = JSON.parse(String(event.data)) as {
            type?: string;
            version?: number;
          };
          if (typeof parsed.version === 'number') {
            version = parsed.version;
          }
        } catch {
          // non-JSON reply still proves WS opened
        }
        try {
          ws?.close();
        } catch {
          // ignore
        }
        finish({
          ok: true,
          rttMs,
          protocolVersion: version
        });
      });

      ws.addEventListener('close', (event) => {
        clearTimeout(timer);
        finish({
          ok: false,
          rttMs: Math.round(performance.now() - t0),
          protocolVersion: null,
          error: `close(${event.code}${event.reason ? `: ${event.reason}` : ''})`
        });
      });

      ws.addEventListener('error', () => {
        // Let close event carry the close code; timeout covers silent stalls.
      });
    } catch (err) {
      clearTimeout(timer);
      finish({
        ok: false,
        rttMs: Math.round(performance.now() - t0),
        protocolVersion: null,
        error: err instanceof Error ? err.message : String(err)
      });
    }
  });
}

function rolePriority(role: string): number {
  if (role === 'EntryGateway') return 3;
  if (role === 'ExitGateway') return 2;
  return 1;
}

function normalizeCandidate(node: RawNymSkimmedNode): NymGatewayCandidate {
  const perf = Number.parseFloat(node.performance ?? '0');
  const hostname = node.entry?.hostname?.trim() || null;
  const ipAddress = node.ip_addresses?.[0]?.trim() || null;
  const wsPort = node.entry?.ws_port ?? 9000;
  const wssPort = node.entry?.wss_port ?? null;
  const wssUrl = hostname && wssPort ? `wss://${hostname}:${wssPort}/` : null;
  const wsHost = ipAddress ?? hostname;
  const wsUrl = wsHost ? `ws://${wsHost}:${wsPort}/` : null;

  return {
    identityKey: node.ed25519_identity_pubkey,
    nodeId: node.node_id,
    role: node.role ?? 'Unknown',
    performance: Number.isFinite(perf) ? perf : 0,
    hostname,
    ipAddress,
    wsPort,
    wssPort,
    wssUrl,
    wsUrl,
    reachable: false,
    protocol: 'none',
    protocolVersion: null,
    rttMs: null
  };
}

/**
 * Queries Nym's official skimmed entry-gateways directory, filters active high-performance
 * nodes, probes live WebSocket handshake reachability (WSS port 9001 first, then optional
 * WS port 9000 fallback when permitted), and recommends the healthiest reachable gateway.
 */
export async function pickHealthyNymGateway(
  options: PickGatewayOptions = {}
): Promise<GatewayPickerReport> {
  const tlsMode: NymTlsMode = options.tlsMode ?? 'auto';
  const runtimeAllowsWs = isPlainWsAllowedInRuntime();
  const allowWsFallback =
    options.allowWsFallback !== undefined
      ? options.allowWsFallback && runtimeAllowsWs
      : tlsMode !== 'wss' && runtimeAllowsWs;
  const minPerformance = options.minPerformance ?? 0.95;
  const maxCandidates = Math.max(1, Math.min(20, options.maxCandidates ?? 8));
  const probeTimeoutMs = Math.max(1000, options.probeTimeoutMs ?? 3500);
  const fetchFn = options.fetchFn ?? globalThis.fetch;
  const probeWsFn = options.probeWsFn ?? defaultProbeGatewayWs;

  if (!fetchFn) {
    return {
      totalDirectoryNodes: 0,
      eligibleNodes: 0,
      probedCount: 0,
      wssReachableCount: 0,
      wsReachableCount: 0,
      allowWsFallback,
      recommended: null,
      recommendedTransportMode: 'none',
      candidates: [],
      diagnosticNote: 'Global fetch API unavailable; cannot query Nym gateway directory.'
    };
  }

  let rawNodes: RawNymSkimmedNode[] = [];
  try {
    const res = await fetchFn(NYM_ENTRY_GATEWAYS_API, {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(10_000)
    });
    if (!res.ok) {
      return {
        totalDirectoryNodes: 0,
        eligibleNodes: 0,
        probedCount: 0,
        wssReachableCount: 0,
        wsReachableCount: 0,
        allowWsFallback,
        recommended: null,
        recommendedTransportMode: 'none',
        candidates: [],
        diagnosticNote: `Nym directory API returned HTTP ${res.status}.`
      };
    }
    const json = (await res.json()) as unknown;
    rawNodes = extractSkimmedNodes(json);
  } catch (err) {
    return {
      totalDirectoryNodes: 0,
      eligibleNodes: 0,
      probedCount: 0,
      wssReachableCount: 0,
      wsReachableCount: 0,
      allowWsFallback,
      recommended: null,
      recommendedTransportMode: 'none',
      candidates: [],
      diagnosticNote: `Failed to fetch Nym directory API: ${err instanceof Error ? err.message : String(err)}`
    };
  }

  const allCandidates = rawNodes
    .map(normalizeCandidate)
    .filter((c) => Boolean(c.identityKey) && (Boolean(c.wssUrl) || Boolean(c.wsUrl)));

  const eligible = allCandidates
    .filter((c) => c.performance >= minPerformance)
    .sort((a, b) => {
      const roleDiff = rolePriority(b.role) - rolePriority(a.role);
      if (roleDiff !== 0) return roleDiff;
      if (b.performance !== a.performance) return b.performance - a.performance;
      return a.nodeId - b.nodeId;
    });

  // If caller requested a preferredGateway, put it first if present in directory
  const preferredKey = options.preferredGateway?.trim();
  const shortlisted: NymGatewayCandidate[] = [];
  if (preferredKey) {
    const found = allCandidates.find((c) => c.identityKey === preferredKey);
    if (found) shortlisted.push({ ...found });
  }
  for (const item of eligible) {
    if (shortlisted.length >= maxCandidates) break;
    if (!shortlisted.some((s) => s.identityKey === item.identityKey)) {
      shortlisted.push({ ...item });
    }
  }

  let wssReachableCount = 0;
  let wsReachableCount = 0;

  // Phase 1: Probe WSS (port 9001) when tlsMode is 'auto' or 'wss'
  if (tlsMode !== 'ws') {
    await Promise.all(
      shortlisted.map(async (cand) => {
        if (!cand.wssUrl) {
          cand.error = 'no wss_port advertised';
          return;
        }
        const res = await probeWsFn(cand.wssUrl, probeTimeoutMs);
        if (res.ok) {
          cand.reachable = true;
          cand.protocol = 'wss';
          cand.protocolVersion = res.protocolVersion;
          cand.rttMs = res.rttMs;
          cand.error = undefined;
          wssReachableCount += 1;
        } else {
          cand.error = `wss: ${res.error ?? 'failed'}`;
        }
      })
    );
  }

  // Phase 2: If no WSS gateway responded and WS fallback is allowed (or tlsMode === 'ws'), probe WS (port 9000)
  if ((tlsMode === 'ws' || (tlsMode === 'auto' && wssReachableCount === 0)) && allowWsFallback) {
    await Promise.all(
      shortlisted.map(async (cand) => {
        if (cand.reachable || !cand.wsUrl) return;
        const res = await probeWsFn(cand.wsUrl, probeTimeoutMs);
        if (res.ok) {
          cand.reachable = true;
          cand.protocol = 'ws';
          cand.protocolVersion = res.protocolVersion;
          cand.rttMs = res.rttMs;
          cand.error = undefined;
          wsReachableCount += 1;
        } else {
          cand.error = cand.error
            ? `${cand.error}; ws: ${res.error ?? 'failed'}`
            : `ws: ${res.error ?? 'failed'}`;
        }
      })
    );
  }

  // Rank reachable candidates: WSS preferred over WS, active role, lowest RTT
  const ranked = [...shortlisted].sort((a, b) => {
    if (a.reachable !== b.reachable) return a.reachable ? -1 : 1;
    if (a.protocol !== b.protocol) {
      if (a.protocol === 'wss') return -1;
      if (b.protocol === 'wss') return 1;
    }
    const roleDiff = rolePriority(b.role) - rolePriority(a.role);
    if (roleDiff !== 0) return roleDiff;
    return (a.rttMs ?? 99_999) - (b.rttMs ?? 99_999);
  });

  const recommended = ranked.find((c) => c.reachable) ?? null;
  const recommendedTransportMode: NymGatewayTransportMode = recommended
    ? recommended.protocol === 'wss'
      ? 'wss-9001'
      : 'ws-9000'
    : 'none';

  let diagnosticNote: string;
  if (recommended && recommended.protocol === 'wss') {
    diagnosticNote = `Picked live TLS gateway ${recommended.identityKey.slice(0, 12)}... (${recommended.wssUrl}, ${recommended.rttMs}ms, v${recommended.protocolVersion ?? '?'}; ${wssReachableCount}/${shortlisted.length} WSS reachable).`;
  } else if (recommended && recommended.protocol === 'ws') {
    diagnosticNote = `WSS:9001 unreachable (${wssReachableCount}/${shortlisted.length}); picked live Nym WS:9000 entry gateway ${recommended.identityKey.slice(0, 12)}... (${recommended.wsUrl}, ${recommended.rttMs}ms, v${recommended.protocolVersion ?? '?'}; ${wsReachableCount}/${shortlisted.length} WS reachable). Traffic remains 100% Sphinx-encrypted inside Nym Mixnet.`;
  } else if (!runtimeAllowsWs) {
    diagnosticNote = `0/${shortlisted.length} Nym WSS:9001 gateways reachable from this HTTPS origin (browser Mixed Content blocks ws://:9000). Fail-closed active with 0 clearnet fallback.`;
  } else {
    diagnosticNote = `0/${shortlisted.length} Nym gateways reachable (WSS=${wssReachableCount}, WS=${wsReachableCount}). Fail-closed active with 0 clearnet fallback.`;
  }

  return {
    totalDirectoryNodes: rawNodes.length,
    eligibleNodes: eligible.length,
    probedCount: shortlisted.length,
    wssReachableCount,
    wsReachableCount,
    allowWsFallback,
    recommended,
    recommendedTransportMode,
    candidates: ranked,
    diagnosticNote
  };
}
