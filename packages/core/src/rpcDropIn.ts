import { FailClosedGuard } from './failClosedGuard.js';
import { BSC_TESTNET_RPC, OPBNB_TESTNET_RPC } from './flowRegistry.js';
import { NymMixnetTransport, type NymTunnelOptions } from './nymAdapter.js';
import { DirectBaselineTransport } from './transport.js';
import type {
  CircuitState,
  EvidenceProvenance,
  ExecutionMode,
  GuardResult
} from './types.js';

export type GuardedBnbNetwork = 'bsc-testnet' | 'opbnb-testnet';

export interface GuardedRpcOptions {
  /** Target BNB Chain testnet (defaults to 'bsc-testnet'). */
  network?: GuardedBnbNetwork;
  /** Optional custom JSON-RPC endpoint URL; defaults to official BSC/opBNB testnet RPC. */
  rpcUrl?: string;
  /** Execution mode (defaults to strict fail-closed 'mixnet'). */
  mode?: ExecutionMode;
  /** Optional pre-configured FailClosedGuard instance to reuse. */
  guard?: FailClosedGuard;
  /** Optional NymMixnetTransport options when creating a default guard. */
  nymOptions?: NymTunnelOptions;
  /** Per-request timeout in milliseconds. */
  timeoutMs?: number;
  /** Optional explicit FLOW_REGISTRY flow ID override (ignored for eth_sendRawTransaction). */
  flowId?: string;
}

export interface Eip1193RequestArgs {
  readonly method: string;
  readonly params?: readonly unknown[] | Record<string, unknown>;
}

export interface GuardedRpcTransport {
  request(args: Eip1193RequestArgs): Promise<unknown>;
  readonly guard: FailClosedGuard;
  readonly nymTransport: NymMixnetTransport | null;
  disconnect(): Promise<void>;
}

/** Structural subset of ethers v6 FetchRequest (zero runtime dependency on ethers). */
export interface EthersFetchRequestLike {
  readonly url: string;
  readonly method: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: Uint8Array | null;
}

/** Structural subset of ethers v6 FetchCancelSignal (zero runtime dependency on ethers). */
export interface EthersCancelSignalLike {
  readonly cancelled?: boolean;
  addListener?(listener: () => void): void;
}

/** Structural match for ethers v6 GetUrlResponse. */
export interface EthersGetUrlResponse {
  statusCode: number;
  statusMessage: string;
  headers: Record<string, string>;
  body: Uint8Array;
}

export type GuardedEthersGetUrlFunc = (
  req: EthersFetchRequestLike,
  signal?: EthersCancelSignalLike
) => Promise<EthersGetUrlResponse>;

export class HopProofFailClosedError extends Error {
  readonly code = 'HOPPROOF_FAIL_CLOSED';
  readonly decision: GuardResult['decision'];
  readonly circuitState: CircuitState;
  readonly provenance: EvidenceProvenance;
  readonly flowId: string;

  constructor(result: GuardResult) {
    super(
      `[HopProof ${result.decision}] ${result.event.reason} (flow=${result.event.flowId}, circuit=${result.circuitState}, clearnetFallback=0)`
    );
    this.name = 'HopProofFailClosedError';
    this.decision = result.decision;
    this.circuitState = result.circuitState;
    this.provenance = result.provenance;
    this.flowId = result.event.flowId;
  }
}

function createOrReuseGuard(options: GuardedRpcOptions): {
  guard: FailClosedGuard;
  nymTransport: NymMixnetTransport | null;
} {
  if (options.guard) {
    return { guard: options.guard, nymTransport: null };
  }
  const nymTransport = new NymMixnetTransport(options.nymOptions);
  const guard = new FailClosedGuard({
    mixnetTransport: nymTransport,
    baselineTransport: new DirectBaselineTransport()
  });
  return { guard, nymTransport };
}

export function resolveFlowIdForRpcMethod(
  method: string,
  network: GuardedBnbNetwork = 'bsc-testnet'
): string {
  switch (method) {
    case 'eth_sendRawTransaction':
      return 'bsc-eth-send-raw-tx';
    case 'eth_getLogs':
      return 'bsc-eth-get-logs';
    case 'eth_gasPrice':
      return 'bsc-eth-gas-price';
    case 'eth_getTransactionReceipt':
      return 'bsc-eth-get-tx-receipt';
    default:
      return network === 'opbnb-testnet'
        ? 'opbnb-eth-block-and-balance'
        : 'bsc-eth-get-balance';
  }
}

function extractJsonRpcMethod(bodyText?: string): string | null {
  if (!bodyText) return null;
  try {
    const parsed = JSON.parse(bodyText) as
      | { method?: unknown }
      | Array<{ method?: unknown }>;
    if (Array.isArray(parsed)) {
      if (parsed.some((item) => item?.method === 'eth_sendRawTransaction')) {
        return 'eth_sendRawTransaction';
      }
      const first = parsed[0]?.method;
      return typeof first === 'string' ? first : null;
    }
    return typeof parsed?.method === 'string' ? parsed.method : null;
  } catch {
    return null;
  }
}

export function resolveFlowIdForFetch(
  url: string,
  bodyText?: string,
  network: GuardedBnbNetwork = 'bsc-testnet'
): string {
  const lower = url.toLowerCase();
  if (lower.includes('telemetry.invalid.local')) {
    return 'blocked-telemetry-leak';
  }
  if (lower.includes('gnfd-') || lower.includes('greenfield')) {
    return lower.includes('/status')
      ? 'greenfield-sp-metadata'
      : 'greenfield-storage-params';
  }
  if (lower.includes('ipify.org')) {
    return 'echo-ip-mixnet';
  }

  const inferredNetwork: GuardedBnbNetwork = lower.includes('opbnb')
    ? 'opbnb-testnet'
    : network;
  const rpcMethod = extractJsonRpcMethod(bodyText);
  if (rpcMethod) {
    return resolveFlowIdForRpcMethod(rpcMethod, inferredNetwork);
  }
  return inferredNetwork === 'opbnb-testnet'
    ? 'opbnb-eth-block-and-balance'
    : 'bsc-eth-get-balance';
}

function normalizeHeaders(headers?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  if (headers instanceof Headers) {
    headers.forEach((value, key) => {
      out[key] = value;
    });
    return out;
  }
  if (Array.isArray(headers)) {
    for (const [key, value] of headers) {
      out[key] = value;
    }
    return out;
  }
  for (const [key, value] of Object.entries(headers)) {
    if (value !== undefined) {
      out[key] = value;
    }
  }
  return out;
}

async function normalizeBodyText(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<string | undefined> {
  const rawBody = init?.body;
  if (rawBody !== undefined && rawBody !== null) {
    if (typeof rawBody === 'string') return rawBody;
    if (rawBody instanceof Uint8Array) {
      return new TextDecoder().decode(rawBody);
    }
    if (rawBody instanceof ArrayBuffer) {
      return new TextDecoder().decode(new Uint8Array(rawBody));
    }
    if (ArrayBuffer.isView(rawBody)) {
      return new TextDecoder().decode(
        new Uint8Array(rawBody.buffer, rawBody.byteOffset, rawBody.byteLength)
      );
    }
    return String(rawBody);
  }
  if (typeof Request !== 'undefined' && input instanceof Request) {
    const text = await input.clone().text();
    return text.length > 0 ? text : undefined;
  }
  return undefined;
}

/**
 * Creates an EIP-1193 compatible JSON-RPC transport backed by FailClosedGuard + NymMixnetTransport.
 * Drop directly into viem's `custom(createGuardedRpcTransport())`.
 */
export function createGuardedRpcTransport(
  options: GuardedRpcOptions = {}
): GuardedRpcTransport {
  const network: GuardedBnbNetwork = options.network ?? 'bsc-testnet';
  const rpcUrl =
    options.rpcUrl ??
    (network === 'opbnb-testnet' ? OPBNB_TESTNET_RPC : BSC_TESTNET_RPC);
  const mode: ExecutionMode = options.mode ?? 'mixnet';
  const { guard, nymTransport } = createOrReuseGuard(options);
  let nextId = 1;

  return {
    guard,
    nymTransport,
    async request({ method, params }: Eip1193RequestArgs): Promise<unknown> {
      const flowId =
        method === 'eth_sendRawTransaction'
          ? 'bsc-eth-send-raw-tx'
          : (options.flowId ?? resolveFlowIdForRpcMethod(method, network));

      const guardRes = await guard.execute({
        flowId,
        mode,
        overrideUrl: rpcUrl,
        overrideBody: JSON.stringify({
          jsonrpc: '2.0',
          id: nextId++,
          method,
          params: params ?? []
        }),
        timeoutMs: options.timeoutMs
      });

      if (!guardRes.allowed || !guardRes.response) {
        throw new HopProofFailClosedError(guardRes);
      }

      if (!guardRes.response.ok) {
        throw new Error(
          guardRes.response.error ?? `HopProof RPC HTTP ${guardRes.response.status}`
        );
      }

      const parsed = JSON.parse(guardRes.response.bodyText) as {
        result?: unknown;
        error?: { code?: number; message?: string };
      };
      if (parsed.error) {
        const rpcErr = new Error(parsed.error.message ?? 'JSON-RPC error') as Error & {
          code?: number;
        };
        if (typeof parsed.error.code === 'number') {
          rpcErr.code = parsed.error.code;
        }
        throw rpcErr;
      }

      return parsed.result;
    },
    async disconnect(): Promise<void> {
      if (nymTransport) {
        await nymTransport.disconnect();
      }
    }
  };
}

/**
 * Creates a standard Fetch API function routed strictly through HopProof's FailClosedGuard.
 * Compatible with viem `http(url, { fetchFn: createGuardedFetch() })` or any fetch-based client.
 */
export function createGuardedFetch(options: GuardedRpcOptions = {}): typeof fetch {
  const network: GuardedBnbNetwork = options.network ?? 'bsc-testnet';
  const mode: ExecutionMode = options.mode ?? 'mixnet';
  const { guard } = createOrReuseGuard(options);

  return async function hopProofFetch(
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    const reqHeaders =
      typeof Request !== 'undefined' && input instanceof Request
        ? normalizeHeaders(input.headers)
        : {};
    const headers = { ...reqHeaders, ...normalizeHeaders(init?.headers) };
    const bodyText = await normalizeBodyText(input, init);
    const rpcMethod = extractJsonRpcMethod(bodyText);

    const flowId =
      rpcMethod === 'eth_sendRawTransaction'
        ? 'bsc-eth-send-raw-tx'
        : (options.flowId ?? resolveFlowIdForFetch(url, bodyText, network));

    const guardRes = await guard.execute({
      flowId,
      mode,
      overrideUrl: url,
      overrideBody: bodyText,
      headers,
      timeoutMs: options.timeoutMs,
      signal: init?.signal ?? undefined
    });

    if (!guardRes.allowed || !guardRes.response) {
      throw new HopProofFailClosedError(guardRes);
    }

    if (!guardRes.response.ok && guardRes.response.status === 0) {
      throw new Error(guardRes.response.error ?? 'HopProof guarded transport failed');
    }

    const status =
      guardRes.response.status >= 200 && guardRes.response.status <= 599
        ? guardRes.response.status
        : 502;

    return new Response(guardRes.response.bodyText, {
      status,
      headers: {
        'content-type': 'application/json',
        'x-hopproof-provenance': guardRes.provenance,
        'x-hopproof-circuit': guardRes.circuitState
      }
    });
  };
}

/**
 * Creates an ethers v6 `FetchRequest.getUrlFunc` adapter routed strictly through FailClosedGuard.
 */
export function createGuardedEthersGetUrl(
  options: GuardedRpcOptions = {}
): GuardedEthersGetUrlFunc {
  const guardedFetch = createGuardedFetch(options);

  return async function hopProofEthersGetUrl(
    req: EthersFetchRequestLike,
    signal?: EthersCancelSignalLike
  ): Promise<EthersGetUrlResponse> {
    const controller = new AbortController();
    if (signal?.cancelled) {
      controller.abort();
    } else if (typeof signal?.addListener === 'function') {
      signal.addListener(() => controller.abort());
    }

    const bodyText =
      req.body && req.body.byteLength > 0
        ? new TextDecoder().decode(req.body)
        : undefined;

    const response = await guardedFetch(req.url, {
      method: req.method,
      headers: { ...req.headers },
      body: bodyText,
      signal: controller.signal
    });

    const responseText = await response.text();
    const headers: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      headers[key.toLowerCase()] = value;
    });

    return {
      statusCode: response.status,
      statusMessage: response.statusText || (response.ok ? 'OK' : 'Error'),
      headers,
      body: new TextEncoder().encode(responseText)
    };
  };
}
