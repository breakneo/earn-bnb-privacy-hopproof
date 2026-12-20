import type {
  EvidenceProvenance,
  HopProofTransport,
  TransportRequest,
  TransportResponse
} from './types.js';

export interface NymTunnelOptions {
  connectTimeoutMs?: number;
  iprAttemptTimeoutMs?: number;
  iprMaxAttempts?: number;
  preferredGateway?: string;
}

export interface NymProbeStatus {
  sdkPackage: string;
  connected: boolean;
  status: 'LIVE_CONNECTED' | 'UNAVAILABLE_FAIL_CLOSED' | 'NOT_ATTEMPTED';
  detail: string;
  elapsedMs: number;
}

type MixFetchModule = typeof import('@nymproject/mix-fetch');

/**
 * Adapter around `@nymproject/mix-fetch` (smolmix WASM tunnel).
 * STRICT RULE: Never falls back to clearnet `fetch()`. Any failure returns
 * `ok: false` with `provenance: 'MIXNET_UNAVAILABLE'` so FailClosedGuard hard-blocks.
 */
export class NymMixnetTransport implements HopProofTransport {
  readonly name = '@nymproject/mix-fetch';
  readonly provenance: EvidenceProvenance = 'LIVE_MIXNET';

  private mod: MixFetchModule | null = null;
  private connected = false;
  private lastStatus: NymProbeStatus = {
    sdkPackage: '@nymproject/mix-fetch@3.1.2',
    connected: false,
    status: 'NOT_ATTEMPTED',
    detail: 'Mixnet tunnel has not been initialized yet.',
    elapsedMs: 0
  };

  constructor(private readonly options: NymTunnelOptions = {}) {}

  getStatus(): NymProbeStatus {
    return { ...this.lastStatus };
  }

  async connect(timeoutMs?: number): Promise<NymProbeStatus> {
    if (this.connected && this.mod) {
      return this.getStatus();
    }

    const effectiveTimeout = timeoutMs ?? this.options.connectTimeoutMs ?? 15_000;
    const t0 = performance.now();

    try {
      const mod = await import('@nymproject/mix-fetch');
      this.mod = mod;

      await Promise.race([
        mod.setupMixTunnel({
          connectTimeoutMs: effectiveTimeout,
          iprAttemptTimeoutMs:
            this.options.iprAttemptTimeoutMs ?? Math.min(8_000, effectiveTimeout),
          iprMaxAttempts: this.options.iprMaxAttempts ?? 2,
          preferredGateway: this.options.preferredGateway
        }),
        new Promise<never>((_, reject) => {
          setTimeout(
            () =>
              reject(
                new Error(
                  `Nym mix-tunnel setup timed out after ${effectiveTimeout}ms`
                )
              ),
            effectiveTimeout + 1000
          );
        })
      ]);

      const state = await mod.getTunnelState();
      const elapsedMs = Math.round(performance.now() - t0);

      if (state.state === 'ready') {
        this.connected = true;
        this.lastStatus = {
          sdkPackage: '@nymproject/mix-fetch@3.1.2',
          connected: true,
          status: 'LIVE_CONNECTED',
          detail: `Connected to live Nym Mixnet tunnel in ${elapsedMs}ms.`,
          elapsedMs
        };
      } else {
        this.connected = false;
        this.lastStatus = {
          sdkPackage: '@nymproject/mix-fetch@3.1.2',
          connected: false,
          status: 'UNAVAILABLE_FAIL_CLOSED',
          detail: `Tunnel state is "${state.state}" (not ready); fail-closed active.`,
          elapsedMs
        };
      }
      return this.getStatus();
    } catch (err) {
      const elapsedMs = Math.round(performance.now() - t0);
      const message = err instanceof Error ? err.message : String(err);
      this.connected = false;
      this.lastStatus = {
        sdkPackage: '@nymproject/mix-fetch@3.1.2',
        connected: false,
        status: 'UNAVAILABLE_FAIL_CLOSED',
        detail: `Mixnet gateway unavailable (${message}); fail-closed active with 0 clearnet fallback.`,
        elapsedMs
      };
      return this.getStatus();
    }
  }

  async disconnect(): Promise<void> {
    if (this.mod && this.connected) {
      try {
        await this.mod.disconnectMixTunnel();
      } catch {
        // Ignore teardown errors
      }
    }
    this.connected = false;
  }

  async send(req: TransportRequest): Promise<TransportResponse> {
    const t0 = performance.now();

    if (!this.connected || !this.mod) {
      const status = await this.connect(req.timeoutMs);
      if (!status.connected || !this.mod) {
        return {
          ok: false,
          status: 0,
          bodyText: '',
          latencyMs: Math.round(performance.now() - t0),
          provenance: 'MIXNET_UNAVAILABLE',
          gatewayInfo: 'nym-mixnet-unavailable',
          error: status.detail
        };
      }
    }

    try {
      const res = await this.mod.mixFetch(req.url, {
        method: req.method,
        headers: req.headers,
        body: req.body,
        signal: AbortSignal.timeout(req.timeoutMs ?? 20_000)
      });
      const bodyText = await res.text();
      return {
        ok: res.ok,
        status: res.status,
        bodyText,
        latencyMs: Math.round(performance.now() - t0),
        provenance: 'LIVE_MIXNET',
        gatewayInfo: 'nym-mixnet-smolmix',
        error: res.ok ? undefined : `Mixnet HTTP ${res.status}`
      };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        bodyText: '',
        latencyMs: Math.round(performance.now() - t0),
        provenance: 'MIXNET_UNAVAILABLE',
        gatewayInfo: 'nym-mixnet-error',
        error: err instanceof Error ? err.message : String(err)
      };
    }
  }
}
