import type { FlowDefinition, NetworkDomain, RoutePolicy } from './types.js';

export const DEFAULT_PUBLIC_CANARY_ADDRESS =
  '0x000000000000000000000000000000000000dEaD';

export const BSC_TESTNET_RPC =
  'https://data-seed-prebsc-1-s1.bnbchain.org:8545';
export const OPBNB_TESTNET_RPC = 'https://opbnb-testnet-rpc.bnbchain.org';
export const GREENFIELD_TESTNET_LCD =
  'https://gnfd-testnet-fullnode-tendermint-us.bnbchain.org';
export const GREENFIELD_TESTNET_SP = 'https://gnfd-testnet-sp1.bnbchain.org';
export const ECHO_IP_ENDPOINT = 'https://api.ipify.org?format=json';

export const FLOW_REGISTRY: readonly FlowDefinition[] = [
  {
    id: 'echo-ip-direct',
    label: 'Echo IP Direct Baseline',
    domain: 'verification',
    protocol: 'echo',
    method: 'GET',
    endpoint: ECHO_IP_ENDPOINT,
    purpose: 'Measure direct client egress IP as baseline control for Echo IP comparison.',
    sensitivity: 'low',
    policy: 'CLEARNET_BASELINE_AUDIT_ONLY',
    allowBaselineBenchmark: true,
    exceptionReason:
      'Required control probe to prove IP separation against Nym Mixnet exit IP; carries zero wallet or chain data.'
  },
  {
    id: 'echo-ip-mixnet',
    label: 'Echo IP via Nym Mixnet',
    domain: 'verification',
    protocol: 'echo',
    method: 'GET',
    endpoint: ECHO_IP_ENDPOINT,
    purpose: 'Verify Nym Mixnet egress IP differs from direct client IP.',
    sensitivity: 'high',
    policy: 'MIXNET_REQUIRED',
    allowBaselineBenchmark: false,
    exceptionReason: 'None. Must fail closed if Mixnet is unavailable or exit IP equals direct IP.'
  },
  {
    id: 'bsc-eth-get-balance',
    label: 'BSC Testnet eth_getBalance',
    domain: 'bsc-testnet',
    chainId: 97,
    protocol: 'json-rpc',
    method: 'POST',
    rpcMethod: 'eth_getBalance',
    endpoint: BSC_TESTNET_RPC,
    purpose: 'Read tBNB account balance without exposing client IP to RPC provider.',
    sensitivity: 'high',
    policy: 'MIXNET_REQUIRED',
    allowBaselineBenchmark: true,
    exceptionReason:
      'Public canary burn address (0x...dEaD) allowed in baseline latency benchmark only; production wallet reads require Mixnet.'
  },
  {
    id: 'bsc-eth-get-logs',
    label: 'BSC Testnet eth_getLogs',
    domain: 'bsc-testnet',
    chainId: 97,
    protocol: 'json-rpc',
    method: 'POST',
    rpcMethod: 'eth_getLogs',
    endpoint: BSC_TESTNET_RPC,
    purpose: 'Query smart contract event logs while shielding watched topics from RPC tracking.',
    sensitivity: 'high',
    policy: 'MIXNET_REQUIRED',
    allowBaselineBenchmark: true,
    exceptionReason:
      'Public latest-block filter allowed in baseline latency benchmark only; user-specific log filters require Mixnet.'
  },
  {
    id: 'bsc-eth-gas-price',
    label: 'BSC Testnet eth_gasPrice',
    domain: 'bsc-testnet',
    chainId: 97,
    protocol: 'json-rpc',
    method: 'POST',
    rpcMethod: 'eth_gasPrice',
    endpoint: BSC_TESTNET_RPC,
    purpose: 'Fetch network fee quote prior to transaction construction.',
    sensitivity: 'medium',
    policy: 'MIXNET_REQUIRED',
    allowBaselineBenchmark: true,
    exceptionReason:
      'Public network fee quote allowed in baseline latency benchmark only; production fee checks route via Mixnet to reduce timing correlation.'
  },
  {
    id: 'bsc-eth-get-tx-receipt',
    label: 'BSC Testnet eth_getTransactionReceipt',
    domain: 'bsc-testnet',
    chainId: 97,
    protocol: 'json-rpc',
    method: 'POST',
    rpcMethod: 'eth_getTransactionReceipt',
    endpoint: BSC_TESTNET_RPC,
    purpose: 'Poll transaction finality without linking client IP to transaction hash.',
    sensitivity: 'high',
    policy: 'MIXNET_REQUIRED',
    allowBaselineBenchmark: true,
    exceptionReason:
      'Synthetic zero-hash canary allowed in baseline latency benchmark only; real user tx receipts require Mixnet.'
  },
  {
    id: 'bsc-eth-send-raw-tx',
    label: 'BSC Testnet eth_sendRawTransaction',
    domain: 'bsc-testnet',
    chainId: 97,
    protocol: 'json-rpc',
    method: 'POST',
    rpcMethod: 'eth_sendRawTransaction',
    endpoint: BSC_TESTNET_RPC,
    purpose: 'Broadcast signed raw transaction through Nym Mixnet to decouple origin IP.',
    sensitivity: 'critical',
    policy: 'MIXNET_REQUIRED',
    allowBaselineBenchmark: false,
    exceptionReason:
      'No exception ever permitted. Transaction broadcast must strictly fail closed if Nym Mixnet is unreachable.'
  },
  {
    id: 'opbnb-eth-block-and-balance',
    label: 'opBNB Testnet RPC Balance & Block',
    domain: 'opbnb-testnet',
    chainId: 5611,
    protocol: 'json-rpc',
    method: 'POST',
    rpcMethod: 'eth_getBalance',
    endpoint: OPBNB_TESTNET_RPC,
    purpose: 'Inspect opBNB L2 state without cross-chain IP correlation to BSC L1.',
    sensitivity: 'high',
    policy: 'MIXNET_REQUIRED',
    allowBaselineBenchmark: true,
    exceptionReason:
      'Public canary burn address allowed in baseline latency benchmark only; production opBNB queries require Mixnet.'
  },
  {
    id: 'greenfield-storage-params',
    label: 'BNB Greenfield Storage Parameters',
    domain: 'greenfield-testnet',
    protocol: 'rest',
    method: 'GET',
    endpoint: `${GREENFIELD_TESTNET_LCD}/greenfield/storage/params`,
    purpose: 'Read Greenfield chain storage metadata and redundancy parameters via Tendermint LCD.',
    sensitivity: 'medium',
    policy: 'MIXNET_REQUIRED',
    allowBaselineBenchmark: true,
    exceptionReason:
      'Public protocol parameter read allowed in baseline latency benchmark only; user-initiated metadata reads require Mixnet.'
  },
  {
    id: 'greenfield-sp-metadata',
    label: 'BNB Greenfield SP Gateway Metadata',
    domain: 'greenfield-testnet',
    protocol: 'rest',
    method: 'GET',
    endpoint: `${GREENFIELD_TESTNET_SP}/status`,
    purpose: 'Query Greenfield Storage Provider gateway health & metadata before object interaction.',
    sensitivity: 'high',
    policy: 'MIXNET_REQUIRED',
    allowBaselineBenchmark: true,
    exceptionReason:
      'Public SP /status probe allowed in baseline latency benchmark only; bucket/object metadata queries require Mixnet.'
  },
  {
    id: 'blocked-telemetry-leak',
    label: 'Unapproved Clearnet Telemetry Trap',
    domain: 'policy-trap',
    protocol: 'rest',
    method: 'POST',
    endpoint: 'https://telemetry.invalid.local/collect',
    purpose: 'Policy enforcement canary proving unapproved clearnet requests are hard-denied.',
    sensitivity: 'critical',
    policy: 'BLOCKED_BY_POLICY',
    allowBaselineBenchmark: false,
    exceptionReason: 'Always blocked before transport execution. Zero clearnet transmission allowed.'
  }
];

export function listFlows(filter?: {
  domain?: NetworkDomain;
  policy?: RoutePolicy;
}): FlowDefinition[] {
  return FLOW_REGISTRY.filter((flow) => {
    if (filter?.domain && flow.domain !== filter.domain) return false;
    if (filter?.policy && flow.policy !== filter.policy) return false;
    return true;
  });
}

export function getFlowById(flowId: string): FlowDefinition | undefined {
  return FLOW_REGISTRY.find((f) => f.id === flowId);
}

export function getBenchmarkableFlows(): FlowDefinition[] {
  return FLOW_REGISTRY.filter(
    (f) => f.allowBaselineBenchmark && f.domain !== 'verification'
  );
}

export function buildDefaultRequestForFlow(
  flow: FlowDefinition,
  options?: { address?: string }
): { headers: Record<string, string>; body?: string } {
  const address = options?.address ?? DEFAULT_PUBLIC_CANARY_ADDRESS;

  if (flow.protocol === 'json-rpc') {
    let params: unknown[] = [];
    switch (flow.rpcMethod) {
      case 'eth_getBalance':
        params = [address, 'latest'];
        break;
      case 'eth_getLogs':
        params = [{ fromBlock: 'latest', toBlock: 'latest' }];
        break;
      case 'eth_gasPrice':
        params = [];
        break;
      case 'eth_getTransactionReceipt':
        params = [
          '0x0000000000000000000000000000000000000000000000000000000000000000'
        ];
        break;
      case 'eth_sendRawTransaction':
        params = ['0x'];
        break;
      default:
        params = [];
    }
    return {
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: flow.rpcMethod ?? 'eth_chainId',
        params
      })
    };
  }

  return {
    headers: { accept: 'application/json' }
  };
}
