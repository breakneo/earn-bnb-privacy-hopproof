import type {
  EvidenceProvenance,
  HopProofTransport,
  TransportRequest,
  TransportResponse
} from './types.js';

function buildCombinedSignal(timeoutMs: number, externalSignal?: AbortSignal): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!externalSignal) return timeoutSignal;
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([timeoutSignal, externalSignal]);
  }
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (externalSignal.aborted) {
    controller.abort(externalSignal.reason);
    return controller.signal;
  }
  externalSignal.addEventListener('abort', onAbort, { once: true });
  timeoutSignal.addEventListener('abort', onAbort, { once: true });
  return controller.signal;
}

export class DirectBaselineTransport implements HopProofTransport {
  readonly name = 'direct-clearnet-baseline';
  readonly provenance: EvidenceProvenance = 'CLEARNET_BASELINE';

  constructor(private readonly fetchImpl?: typeof fetch) {}

  async send(req: TransportRequest): Promise<TransportResponse> {
    if (req.signal?.aborted) {
      const abortErr = new Error('Request cancelled by user.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    const t0 = performance.now();
    try {
      const fetchFn = this.fetchImpl ?? globalThis.fetch.bind(globalThis);
      const res = await fetchFn(req.url, {
        method: req.method,
        headers: req.headers,
        body: req.body,
        signal: buildCombinedSignal(req.timeoutMs ?? 12_000, req.signal)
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
      if (req.signal?.aborted) {
        const abortErr = new Error('Request cancelled by user.');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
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
