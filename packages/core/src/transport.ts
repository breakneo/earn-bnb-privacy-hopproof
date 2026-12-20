import type {
  EvidenceProvenance,
  HopProofTransport,
  TransportRequest,
  TransportResponse
} from './types.js';

export class DirectBaselineTransport implements HopProofTransport {
  readonly name = 'direct-clearnet-baseline';
  readonly provenance: EvidenceProvenance = 'CLEARNET_BASELINE';

  constructor(private readonly fetchImpl?: typeof fetch) {}

  async send(req: TransportRequest): Promise<TransportResponse> {
    const t0 = performance.now();
    try {
      const fetchFn = this.fetchImpl ?? globalThis.fetch.bind(globalThis);
      const res = await fetchFn(req.url, {
        method: req.method,
        headers: req.headers,
        body: req.body,
        signal: AbortSignal.timeout(req.timeoutMs ?? 12_000)
      });
      const bodyText = await res.text();
      return {
        ok: res.ok,
        status: res.status,
        bodyText,
        latencyMs: Math.round(performance.now() - t0),
        provenance: 'CLEARNET_BASELINE',
        gatewayInfo: 'direct-https-baseline',
        error: res.ok ? undefined : `HTTP ${res.status}`
      };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        bodyText: '',
        latencyMs: Math.round(performance.now() - t0),
        provenance: 'CLEARNET_BASELINE',
        gatewayInfo: 'direct-https-baseline',
        error: err instanceof Error ? err.message : String(err)
      };
    }
  }
}
