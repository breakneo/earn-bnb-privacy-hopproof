import {
  isPlainWsAllowedInRuntime,
  isValidNymGatewayId,
  isValidNymIprAddress,
  pickHealthyNymGateway,
  type GatewayPickerReport,
  type NymGatewayTransportMode,
  type NymTlsMode
} from './gatewayPicker.js';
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
  preferredIpr?: string;
  tlsMode?: NymTlsMode;
  autoPickGateway?: boolean;
  debug?: boolean;
}

export interface NymProbeStatus {
  sdkPackage: string;
  connected: boolean;
  status: 'LIVE_CONNECTED' | 'UNAVAILABLE_FAIL_CLOSED' | 'NOT_ATTEMPTED';
  detail: string;
  elapsedMs: number;
  selectedGateway?: string;
  selectedIpr?: string;
  transportMode?: NymGatewayTransportMode;
  pickerReport?: GatewayPickerReport;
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
  private options: NymTunnelOptions;
  private lastStatus: NymProbeStatus = {
    sdkPackage: '@nymproject/mix-fetch@3.1.2',
    connected: false,
    status: 'NOT_ATTEMPTED',
    detail: 'Mixnet tunnel has not been initialized yet.',
    elapsedMs: 0,
    transportMode: 'none'
  };

  constructor(options: NymTunnelOptions = {}) {
    this.options = { ...options };
  }

  getOptions(): NymTunnelOptions {
    return { ...this.options };
  }

  updateOptions(next: Partial<NymTunnelOptions>): void {
    this.options = { ...this.options, ...next };
  }

  getStatus(): NymProbeStatus {
    return { ...this.lastStatus };
  }

  async connect(timeoutMs?: number, signal?: AbortSignal): Promise<NymProbeStatus> {
    if (signal?.aborted) {
      const abortErr = new Error('Mixnet connection cancelled by user.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    if (this.connected && this.mod) {
      return this.getStatus();
    }

    const effectiveTimeout = timeoutMs ?? this.options.connectTimeoutMs ?? 45_000;
    const t0 = performance.now();

    const userPreferredGateway = this.options.preferredGateway?.trim() || undefined;
    const userPreferredIpr = this.options.preferredIpr?.trim() || undefined;
    const tlsMode: NymTlsMode = this.options.tlsMode ?? 'auto';
    const autoPickGateway = this.options.autoPickGateway ?? true;

    // Validate explicit user-provided gateway / IPR identifiers before touching network
    if (userPreferredGateway && !isValidNymGatewayId(userPreferredGateway)) {
      this.connected = false;
      this.lastStatus = {
        sdkPackage: '@nymproject/mix-fetch@3.1.2',
        connected: false,
        status: 'UNAVAILABLE_FAIL_CLOSED',
        detail: `Invalid preferredGateway "${userPreferredGateway}": expected Base58 ed25519 identity key (32–50 chars).`,
        elapsedMs: Math.round(performance.now() - t0),
        transportMode: 'none'
      };
      return this.getStatus();
    }

    if (userPreferredIpr && !isValidNymIprAddress(userPreferredIpr)) {
      this.connected = false;
      this.lastStatus = {
        sdkPackage: '@nymproject/mix-fetch@3.1.2',
        connected: false,
        status: 'UNAVAILABLE_FAIL_CLOSED',
        detail: `Invalid preferredIpr "${userPreferredIpr}": expected <id>.<enc>@<gateway> Nym address.`,
        elapsedMs: Math.round(performance.now() - t0),
        transportMode: 'none'
      };
      return this.getStatus();
    }

    if (tlsMode === 'ws' && !isPlainWsAllowedInRuntime()) {
      this.connected = false;
      this.lastStatus = {
        sdkPackage: '@nymproject/mix-fetch@3.1.2',
        connected: false,
        status: 'UNAVAILABLE_FAIL_CLOSED',
        detail:
          'Plain WS (port 9000) is blocked by browser Mixed Content policy on HTTPS origins; use WSS or run from CLI / http://localhost.',
        elapsedMs: Math.round(performance.now() - t0),
        transportMode: 'none'
      };
      return this.getStatus();
    }

    let selectedGateway = userPreferredGateway;
    let forceTls = tlsMode !== 'ws';
    let transportMode: NymGatewayTransportMode = forceTls ? 'wss-9001' : 'ws-9000';
    let pickerReport: GatewayPickerReport | undefined;

    if (autoPickGateway) {
      const abortPromise = signal
        ? new Promise<never>((_, reject) => {
            if (signal.aborted) {
              const e = new Error('Mixnet connection cancelled by user.');
              e.name = 'AbortError';
              reject(e);
              return;
            }
            signal.addEventListener(
              'abort',
              () => {
                const e = new Error('Mixnet connection cancelled by user.');
                e.name = 'AbortError';
                reject(e);
              },
              { once: true }
            );
          })
        : null;

      const pickPromise = pickHealthyNymGateway({
        tlsMode,
        preferredGateway: userPreferredGateway,
        maxCandidates: 8,
        probeTimeoutMs: Math.min(4000, Math.floor(effectiveTimeout / 4))
      });
      pickerReport = abortPromise
        ? await Promise.race([pickPromise, abortPromise])
        : await pickPromise;

      if (pickerReport.recommended) {
        if (!selectedGateway) {
          selectedGateway = pickerReport.recommended.identityKey;
        }
        forceTls = pickerReport.recommended.protocol === 'wss';
        transportMode = pickerReport.recommendedTransportMode;
      } else if (tlsMode === 'auto' || tlsMode === 'wss') {
        const elapsedMs = Math.round(performance.now() - t0);
        this.connected = false;
        this.lastStatus = {
          sdkPackage: '@nymproject/mix-fetch@3.1.2',
          connected: false,
          status: 'UNAVAILABLE_FAIL_CLOSED',
          detail: pickerReport.diagnosticNote,
          elapsedMs,
          selectedGateway,
          selectedIpr: userPreferredIpr,
          transportMode: 'none',
          pickerReport
        };
        return this.getStatus();
      }
    }

    try {
      const mod = await import('@nymproject/mix-fetch');
      this.mod = mod;

      const raceList: Promise<unknown>[] = [
        mod.setupMixTunnel({
          connectTimeoutMs: effectiveTimeout,
          iprAttemptTimeoutMs:
            this.options.iprAttemptTimeoutMs ?? Math.min(25_000, effectiveTimeout),
          iprMaxAttempts: this.options.iprMaxAttempts ?? 3,
          preferredGateway: selectedGateway,
          preferredIpr: userPreferredIpr,
          forceTls,
          debug: this.options.debug ?? false
        }),
        new Promise<never>((_, reject) => {
          setTimeout(
            () =>
              reject(
                new Error(
                  `Nym mix-tunnel setup timed out after ${effectiveTimeout}ms`
                )
              ),
            effectiveTimeout + 2000
          );
        })
      ];

      if (signal) {
        raceList.push(
          new Promise<never>((_, reject) => {
            if (signal.aborted) {
              const e = new Error('Mixnet connection cancelled by user.');
              e.name = 'AbortError';
              reject(e);
              return;
            }
            signal.addEventListener(
              'abort',
              () => {
                const e = new Error('Mixnet connection cancelled by user.');
                e.name = 'AbortError';
                reject(e);
              },
              { once: true }
            );
          })
        );
      }

      await Promise.race(raceList);

      const state = await mod.getTunnelState();
      const elapsedMs = Math.round(performance.now() - t0);

      if (state.state === 'ready') {
        this.connected = true;
        const gwLabel = selectedGateway
          ? `gateway ${selectedGateway.slice(0, 12)}...`
          : 'auto-selected gateway';
        const iprLabel = userPreferredIpr
          ? `, IPR ${userPreferredIpr.slice(0, 12)}...`
          : ', auto-discovered IPR';
        this.lastStatus = {
          sdkPackage: '@nymproject/mix-fetch@3.1.2',
          connected: true,
          status: 'LIVE_CONNECTED',
          detail: `Connected to live Nym Mixnet tunnel in ${elapsedMs}ms via ${transportMode} (${gwLabel}${iprLabel}).`,
          elapsedMs,
          selectedGateway,
          selectedIpr: userPreferredIpr,
          transportMode,
          pickerReport
        };
      } else {
        this.connected = false;
        this.lastStatus = {
          sdkPackage: '@nymproject/mix-fetch@3.1.2',
          connected: false,
          status: 'UNAVAILABLE_FAIL_CLOSED',
          detail: `Tunnel state is "${state.state}" (not ready); fail-closed active.`,
          elapsedMs,
          selectedGateway,
          selectedIpr: userPreferredIpr,
          transportMode: 'none',
          pickerReport
        };
      }
      return this.getStatus();
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
        const abortErr = new Error('Mixnet connection cancelled by user.');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      const elapsedMs = Math.round(performance.now() - t0);
      const message = err instanceof Error ? err.message : String(err);
      this.connected = false;
      this.lastStatus = {
        sdkPackage: '@nymproject/mix-fetch@3.1.2',
        connected: false,
        status: 'UNAVAILABLE_FAIL_CLOSED',
        detail: `Mixnet gateway unavailable (${message}); fail-closed active with 0 clearnet fallback.`,
        elapsedMs,
        selectedGateway,
        selectedIpr: userPreferredIpr,
        transportMode: 'none',
        pickerReport
      };
      return this.getStatus();
    }
  }

  async reconnect(timeoutMs?: number): Promise<NymProbeStatus> {
    await this.disconnect();
    return this.connect(timeoutMs);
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
    if (req.signal?.aborted) {
      const abortErr = new Error('Request cancelled by user.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    const t0 = performance.now();

    if (!this.connected || !this.mod) {
      const status = await this.connect(req.timeoutMs, req.signal);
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
      const timeoutSignal = AbortSignal.timeout(req.timeoutMs ?? 35_000);
      const combinedSignal =
        req.signal && typeof AbortSignal.any === 'function'
          ? AbortSignal.any([timeoutSignal, req.signal])
          : req.signal ?? timeoutSignal;

      const res = await this.mod.mixFetch(req.url, {
        method: req.method,
        headers: req.headers,
        body: req.body,
        signal: combinedSignal
      });
      const bodyText = await res.text();
      return {
        ok: res.ok,
        status: res.status,
        bodyText,
        latencyMs: Math.round(performance.now() - t0),
        provenance: 'LIVE_MIXNET',
        gatewayInfo: this.lastStatus.selectedGateway
          ? `nym-smolmix:${this.lastStatus.transportMode}:${this.lastStatus.selectedGateway.slice(0, 10)}`
          : 'nym-mixnet-smolmix',
        error: res.ok ? undefined : `Mixnet HTTP ${res.status}`
      };
    } catch (err) {
      if (req.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
        const abortErr = new Error('Request cancelled by user.');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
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
