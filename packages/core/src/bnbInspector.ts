import { FailClosedGuard } from './failClosedGuard.js';
import {
  BSC_TESTNET_RPC,
  DEFAULT_PUBLIC_CANARY_ADDRESS,
  OPBNB_TESTNET_RPC
} from './flowRegistry.js';
import type { EvidenceProvenance, ExecutionMode } from './types.js';

export interface BnbInspectionResult {
  network: 'bsc-testnet' | 'opbnb-testnet';
  chainIdHex: string;
  chainIdDecimal: number;
  blockNumber: number;
  gasPriceGwei: string;
  address: string;
  balanceWei: string;
  balanceTbnb: string;
  latencyMs: number;
  provenance: EvidenceProvenance;
  blockedReason?: string;
}

export function formatWeiToEther(weiHex: string, decimals = 6): string {
  const wei = BigInt(weiHex);
  const base = 10n ** 18n;
  const whole = wei / base;
  const frac = wei % base;
  const fracStr = frac.toString().padStart(18, '0').slice(0, decimals);
  return `${whole.toString()}.${fracStr}`;
}

export function formatWeiToGwei(weiHex: string): string {
  const wei = BigInt(weiHex);
  if (wei === 0n) return '0.00';
  const base = 10n ** 9n;
  const whole = wei / base;
  const rem = wei % base;

  // For >= 0.01 Gwei, preserve standard 2-decimal formatting (e.g. "1.00", "0.10")
  if (wei >= 10_000_000n) {
    const frac = (rem * 100n) / base;
    return `${whole.toString()}.${frac.toString().padStart(2, '0')}`;
  }

  // For ultra-low L2 gas (e.g. opBNB < 0.01 Gwei), keep up to 6 fractional digits
  const micro = (rem * 1_000_000n) / base;
  if (micro === 0n) {
    return '< 0.000001';
  }
  const trimmed = micro.toString().padStart(6, '0').replace(/0+$/, '');
  return `0.${trimmed}`;
}

export function formatNumberWithCommas(numericStr: string): string {
  const [intPart, decPart] = numericStr.split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decPart !== undefined ? `${formattedInt}.${decPart}` : formattedInt;
}

export function isValidEvmAddress(address: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(address.trim());
}

async function rpcCall(
  guard: FailClosedGuard,
  flowId: string,
  url: string,
  method: string,
  params: unknown[],
  mode: ExecutionMode,
  options?: { signal?: AbortSignal; timeoutMs?: number }
): Promise<{
  ok: boolean;
  result?: string;
  latencyMs: number;
  provenance: EvidenceProvenance;
  error?: string;
}> {
  const guardRes = await guard.execute({
    flowId,
    mode,
    overrideUrl: url,
    overrideBody: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method,
      params
    }),
    signal: options?.signal,
    timeoutMs: options?.timeoutMs
  });

  if (!guardRes.allowed || !guardRes.response) {
    return {
      ok: false,
      latencyMs: guardRes.event.latencyMs,
      provenance: guardRes.provenance,
      error: guardRes.event.reason
    };
  }

  if (!guardRes.response.ok) {
    return {
      ok: false,
      latencyMs: guardRes.response.latencyMs,
      provenance: guardRes.response.provenance,
      error: guardRes.response.error ?? `HTTP ${guardRes.response.status}`
    };
  }

  try {
    const json = JSON.parse(guardRes.response.bodyText) as {
      result?: string;
      error?: { message?: string };
    };
    if (json.error) {
      return {
        ok: false,
        latencyMs: guardRes.response.latencyMs,
        provenance: guardRes.response.provenance,
        error: json.error.message ?? 'JSON-RPC error'
      };
    }
    return {
      ok: true,
      result: json.result,
      latencyMs: guardRes.response.latencyMs,
      provenance: guardRes.response.provenance
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: guardRes.response.latencyMs,
      provenance: guardRes.response.provenance,
      error: err instanceof Error ? err.message : 'Invalid JSON-RPC response'
    };
  }
}

export async function inspectBnbNetwork(options: {
  guard: FailClosedGuard;
  network: 'bsc-testnet' | 'opbnb-testnet';
  address?: string;
  mode: ExecutionMode;
  signal?: AbortSignal;
  timeoutMs?: number;
  onStage?: (stage: string) => void;
}): Promise<BnbInspectionResult> {
  const address = (options.address ?? DEFAULT_PUBLIC_CANARY_ADDRESS).trim();
  if (!isValidEvmAddress(address)) {
    throw new Error(`Invalid EVM address: ${address}`);
  }

  const isBsc = options.network === 'bsc-testnet';
  const url = isBsc ? BSC_TESTNET_RPC : OPBNB_TESTNET_RPC;
  const balanceFlow = isBsc
    ? 'bsc-eth-get-balance'
    : 'opbnb-eth-block-and-balance';
  const gasFlow = isBsc ? 'bsc-eth-gas-price' : 'opbnb-eth-block-and-balance';
  const callOpts = { signal: options.signal, timeoutMs: options.timeoutMs };

  const t0 = performance.now();
  let chainRes;
  let blockRes;
  let gasRes;
  let balRes;

  if (options.mode === 'mixnet') {
    options.onStage?.('Probing Nym entry gateway & connecting smolmix tunnel...');
    chainRes = await rpcCall(
      options.guard,
      balanceFlow,
      url,
      'eth_chainId',
      [],
      options.mode,
      callOpts
    );

    if (!chainRes.ok || !chainRes.result) {
      const totalMs = Math.round(performance.now() - t0);
      return {
        network: options.network,
        chainIdHex: isBsc ? '0x61' : '0x15eb',
        chainIdDecimal: isBsc ? 97 : 5611,
        blockNumber: 0,
        gasPriceGwei: '0.00',
        address,
        balanceWei: '0',
        balanceTbnb: '0.000000',
        latencyMs: totalMs,
        provenance: chainRes.provenance ?? 'MIXNET_UNAVAILABLE',
        blockedReason: chainRes.error ?? 'RPC query blocked or unavailable'
      };
    }

    options.onStage?.(
      `Querying ${isBsc ? 'BSC Testnet' : 'opBNB Testnet'} RPC via Nym Mixnet...`
    );
    [blockRes, gasRes, balRes] = await Promise.all([
      rpcCall(options.guard, balanceFlow, url, 'eth_blockNumber', [], options.mode, callOpts),
      rpcCall(options.guard, gasFlow, url, 'eth_gasPrice', [], options.mode, callOpts),
      rpcCall(
        options.guard,
        balanceFlow,
        url,
        'eth_getBalance',
        [address, 'latest'],
        options.mode,
        callOpts
      )
    ]);
  } else {
    options.onStage?.(
      `Querying ${isBsc ? 'BSC Testnet' : 'opBNB Testnet'} JSON-RPC (clearnet baseline)...`
    );
    [chainRes, blockRes, gasRes, balRes] = await Promise.all([
      rpcCall(options.guard, balanceFlow, url, 'eth_chainId', [], options.mode, callOpts),
      rpcCall(options.guard, balanceFlow, url, 'eth_blockNumber', [], options.mode, callOpts),
      rpcCall(options.guard, gasFlow, url, 'eth_gasPrice', [], options.mode, callOpts),
      rpcCall(
        options.guard,
        balanceFlow,
        url,
        'eth_getBalance',
        [address, 'latest'],
        options.mode,
        callOpts
      )
    ]);
  }

  const totalMs = Math.round(performance.now() - t0);
  const failed = [chainRes, blockRes, gasRes, balRes].find((r) => !r.ok);

  if (failed || !chainRes.result || !blockRes.result || !gasRes.result || !balRes.result) {
    return {
      network: options.network,
      chainIdHex: isBsc ? '0x61' : '0x15eb',
      chainIdDecimal: isBsc ? 97 : 5611,
      blockNumber: 0,
      gasPriceGwei: '0.00',
      address,
      balanceWei: '0',
      balanceTbnb: '0.000000',
      latencyMs: totalMs,
      provenance: failed?.provenance ?? 'MIXNET_UNAVAILABLE',
      blockedReason: failed?.error ?? 'RPC query blocked or unavailable'
    };
  }

  return {
    network: options.network,
    chainIdHex: chainRes.result,
    chainIdDecimal: Number(BigInt(chainRes.result)),
    blockNumber: Number(BigInt(blockRes.result)),
    gasPriceGwei: formatWeiToGwei(gasRes.result),
    address,
    balanceWei: BigInt(balRes.result).toString(),
    balanceTbnb: formatWeiToEther(balRes.result, 6),
    latencyMs: totalMs,
    provenance: balRes.provenance
  };
}
