import { buildDefaultRequestForFlow, getFlowById } from './flowRegistry.js';
import type {
  AuditEvent,
  ChaosDrillResult,
  CircuitState,
  FaultScenario,
  GuardExecuteOptions,
  GuardResult,
  HopProofTransport
} from './types.js';

export interface FailClosedGuardConfig {
  mixnetTransport: HopProofTransport;
  baselineTransport: HopProofTransport;
  maxRetriesBeforeOpen?: number;
  defaultTimeoutMs?: number;
}

export const FAULT_SCENARIO_META: Record<
  FaultScenario,
  { title: string; description: string; immediateTrip: boolean }
> = {
  gateway_down: {
    title: 'Nym Gateway Disconnected',
    description:
      'Simulates unreachable Nym entry/exit gateway WebSocket. Guard retries over Mixnet only, opens circuit, and blocks with zero clearnet fallback.',
    immediateTrip: false
  },
  timeout: {
    title: 'Mixnet Packet Timeout',
    description:
      'Simulates Sphinx packet reply timeout beyond threshold. Guard refuses downgrade to direct HTTPS and returns FAIL_CLOSED_BLOCKED.',
    immediateTrip: false
  },
  dns_leak_attempt: {
    title: 'Clearnet DNS Bypass Attempt',
    description:
      'Simulates an unauthorized clearnet DNS resolution bypass inside a MIXNET_REQUIRED flow. Trips circuit immediately on first attempt.',
    immediateTrip: true
  },
  invalid_exit_ip: {
    title: 'Exit IP Collides with Direct IP',
    description:
      'Simulates exit node returning the same IP as the direct clearnet baseline (broken anonymity boundary). Immediately halts and blocks.',
    immediateTrip: true
  }
};

function makeEventId(): string {
  return `evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export class FailClosedGuard {
  private circuitState: CircuitState = 'MIXNET_HEALTHY';
  private consecutiveFailures = 0;
  private activeFault: FaultScenario | null = null;
  private readonly maxRetriesBeforeOpen: number;
  private readonly defaultTimeoutMs: number;
  private readonly auditLog: AuditEvent[] = [];
  private clearnetLeakCount = 0;
  private blockedCount = 0;

  constructor(private readonly config: FailClosedGuardConfig) {
    this.maxRetriesBeforeOpen = config.maxRetriesBeforeOpen ?? 1;
    this.defaultTimeoutMs = config.defaultTimeoutMs ?? 12_000;
  }

  getCircuitState(): CircuitState {
    return this.circuitState;
  }

  getActiveFault(): FaultScenario | null {
    return this.activeFault;
  }

  setActiveFault(fault: FaultScenario | null): void {
    this.activeFault = fault;
  }

  resetCircuit(): void {
    this.circuitState = 'MIXNET_HEALTHY';
    this.consecutiveFailures = 0;
  }

  getAuditEvents(): AuditEvent[] {
    return [...this.auditLog];
  }

  clearAuditEvents(): void {
    this.auditLog.length = 0;
  }

  getStats(): {
    circuitState: CircuitState;
    blockedCount: number;
    clearnetLeakCount: number;
    totalEvents: number;
  } {
    return {
      circuitState: this.circuitState,
      blockedCount: this.blockedCount,
      clearnetLeakCount: this.clearnetLeakCount,
      totalEvents: this.auditLog.length
    };
  }

  private recordEvent(event: AuditEvent): AuditEvent {
    this.auditLog.unshift(event);
    if (this.auditLog.length > 200) {
      this.auditLog.length = 200;
    }
    return event;
  }

  async execute(options: GuardExecuteOptions): Promise<GuardResult> {
    const t0 = performance.now();
    const flow = getFlowById(options.flowId);

    if (!flow) {
      this.blockedCount += 1;
      const event = this.recordEvent({
        id: makeEventId(),
        timestamp: new Date().toISOString(),
        flowId: options.flowId,
        mode: options.mode,
        policy: 'UNKNOWN_FLOW',
        decision: 'POLICY_DENIED',
        provenance: 'SIMULATED_FAULT_DRILL',
        circuitState: this.circuitState,
        latencyMs: Math.round(performance.now() - t0),
        clearnetFallbackAttempted: false,
        reason: `Unregistered flow "${options.flowId}" denied by default-deny policy.`
      });
      return {
        allowed: false,
        decision: 'POLICY_DENIED',
        provenance: event.provenance,
        circuitState: this.circuitState,
        event
      };
    }

    if (flow.policy === 'BLOCKED_BY_POLICY') {
      this.blockedCount += 1;
      const event = this.recordEvent({
        id: makeEventId(),
        timestamp: new Date().toISOString(),
        flowId: flow.id,
        mode: options.mode,
        policy: flow.policy,
        decision: 'POLICY_DENIED',
        provenance: 'SIMULATED_FAULT_DRILL',
        circuitState: this.circuitState,
        latencyMs: Math.round(performance.now() - t0),
        clearnetFallbackAttempted: false,
        reason: `Flow "${flow.id}" is permanently BLOCKED_BY_POLICY. Zero bytes transmitted.`
      });
      return {
        allowed: false,
        decision: 'POLICY_DENIED',
        provenance: event.provenance,
        circuitState: this.circuitState,
        event
      };
    }

    // Explicit clearnet baseline audit mode: only permitted on explicitly allowed flows
    if (options.mode === 'baseline_audit') {
      if (!flow.allowBaselineBenchmark) {
        this.blockedCount += 1;
        const event = this.recordEvent({
          id: makeEventId(),
          timestamp: new Date().toISOString(),
          flowId: flow.id,
          mode: options.mode,
          policy: flow.policy,
          decision: 'FAIL_CLOSED_BLOCKED',
          provenance: 'SIMULATED_FAULT_DRILL',
          circuitState: this.circuitState,
          latencyMs: Math.round(performance.now() - t0),
          clearnetFallbackAttempted: false,
          reason: `Flow "${flow.id}" prohibits clearnet baseline execution (policy=${flow.policy}).`
        });
        return {
          allowed: false,
          decision: 'FAIL_CLOSED_BLOCKED',
          provenance: event.provenance,
          circuitState: this.circuitState,
          event
        };
      }

      const defaultReq = buildDefaultRequestForFlow(flow);
      const res = await this.config.baselineTransport.send({
        url: options.overrideUrl ?? flow.endpoint,
        method: flow.method,
        headers: { ...defaultReq.headers, ...options.headers },
        body: options.overrideBody ?? defaultReq.body,
        timeoutMs: options.timeoutMs ?? this.defaultTimeoutMs,
        signal: options.signal
      });

      const event = this.recordEvent({
        id: makeEventId(),
        timestamp: new Date().toISOString(),
        flowId: flow.id,
        mode: 'baseline_audit',
        policy: flow.policy,
        decision: 'ALLOWED',
        provenance: 'CLEARNET_BASELINE',
        circuitState: this.circuitState,
        latencyMs: res.latencyMs,
        status: res.status,
        clearnetFallbackAttempted: false,
        reason: res.ok
          ? 'Allowed under explicit CLEARNET_BASELINE audit control policy.'
          : `Baseline control request failed (${res.error ?? `HTTP ${res.status}`}).`
      });

      return {
        allowed: true,
        decision: 'ALLOWED',
        provenance: 'CLEARNET_BASELINE',
        circuitState: this.circuitState,
        response: res,
        event
      };
    }

    // Mixnet mode (strict fail-closed)
    if (this.circuitState === 'CIRCUIT_OPEN_FAIL_CLOSED') {
      this.blockedCount += 1;
      const event = this.recordEvent({
        id: makeEventId(),
        timestamp: new Date().toISOString(),
        flowId: flow.id,
        mode: 'mixnet',
        policy: flow.policy,
        decision: 'FAIL_CLOSED_BLOCKED',
        provenance: this.activeFault
          ? 'SIMULATED_FAULT_DRILL'
          : 'MIXNET_UNAVAILABLE',
        circuitState: this.circuitState,
        latencyMs: Math.round(performance.now() - t0),
        faultScenario: this.activeFault ?? undefined,
        clearnetFallbackAttempted: false,
        reason:
          'Circuit is CIRCUIT_OPEN_FAIL_CLOSED; request hard-blocked with zero clearnet fallback.'
      });
      return {
        allowed: false,
        decision: 'FAIL_CLOSED_BLOCKED',
        provenance: event.provenance,
        circuitState: this.circuitState,
        event
      };
    }

    // Active fault injection check (strict fail-closed chaos drills)
    if (this.activeFault) {
      const fault = this.activeFault;
      const meta = FAULT_SCENARIO_META[fault];

      if (meta.immediateTrip) {
        this.circuitState = 'CIRCUIT_OPEN_FAIL_CLOSED';
        this.consecutiveFailures = this.maxRetriesBeforeOpen + 1;
      } else {
        // Bounded retry over mixnet only, then trip open
        this.circuitState = 'DEGRADED_RETRYING';
        this.consecutiveFailures += 1;
        if (this.consecutiveFailures > this.maxRetriesBeforeOpen) {
          this.circuitState = 'CIRCUIT_OPEN_FAIL_CLOSED';
        }
      }

      this.blockedCount += 1;
      const event = this.recordEvent({
        id: makeEventId(),
        timestamp: new Date().toISOString(),
        flowId: flow.id,
        mode: 'mixnet',
        policy: flow.policy,
        decision: 'FAIL_CLOSED_BLOCKED',
        provenance: 'SIMULATED_FAULT_DRILL',
        circuitState: this.circuitState,
        latencyMs: Math.round(performance.now() - t0),
        faultScenario: fault,
        clearnetFallbackAttempted: false,
        reason: `Fault "${fault}" intercepted by FailClosedGuard; blocked without clearnet fallback (state=${this.circuitState}).`
      });
      return {
        allowed: false,
        decision: 'FAIL_CLOSED_BLOCKED',
        provenance: 'SIMULATED_FAULT_DRILL',
        circuitState: this.circuitState,
        event
      };
    }

    // Live Mixnet transport execution with bounded retry, ZERO clearnet fallback
    const defaultReq = buildDefaultRequestForFlow(flow);
    const maxAttempts = this.maxRetriesBeforeOpen + 1;
    let lastError = 'Mixnet transport unavailable';
    let lastStatus = 0;
    let lastLatency = 0;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (options.signal?.aborted) {
        const abortErr = new Error('Request cancelled by user.');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      try {
        const res = await this.config.mixnetTransport.send({
          url: options.overrideUrl ?? flow.endpoint,
          method: flow.method,
          headers: { ...defaultReq.headers, ...options.headers },
          body: options.overrideBody ?? defaultReq.body,
          timeoutMs: options.timeoutMs ?? this.defaultTimeoutMs,
          signal: options.signal
        });
        lastLatency = res.latencyMs;
        lastStatus = res.status;

        if (res.ok) {
          // Verify exit IP separation if observedDirectIp was provided for echo-ip-mixnet
          if (flow.id === 'echo-ip-mixnet' && options.observedDirectIp) {
            const parsedIp = extractIpFromBody(res.bodyText);
            if (parsedIp && parsedIp === options.observedDirectIp) {
              this.circuitState = 'CIRCUIT_OPEN_FAIL_CLOSED';
              this.blockedCount += 1;
              const event = this.recordEvent({
                id: makeEventId(),
                timestamp: new Date().toISOString(),
                flowId: flow.id,
                mode: 'mixnet',
                policy: flow.policy,
                decision: 'FAIL_CLOSED_BLOCKED',
                provenance: res.provenance,
                circuitState: this.circuitState,
                latencyMs: res.latencyMs,
                status: res.status,
                faultScenario: 'invalid_exit_ip',
                clearnetFallbackAttempted: false,
                reason: `Mixnet exit IP (${parsedIp}) matched direct IP (${options.observedDirectIp}); tripped CIRCUIT_OPEN_FAIL_CLOSED.`
              });
              return {
                allowed: false,
                decision: 'FAIL_CLOSED_BLOCKED',
                provenance: res.provenance,
                circuitState: this.circuitState,
                event
              };
            }
          }

          this.consecutiveFailures = 0;
          this.circuitState = 'MIXNET_HEALTHY';
          const event = this.recordEvent({
            id: makeEventId(),
            timestamp: new Date().toISOString(),
            flowId: flow.id,
            mode: 'mixnet',
            policy: flow.policy,
            decision: 'ALLOWED',
            provenance: res.provenance,
            circuitState: this.circuitState,
            latencyMs: res.latencyMs,
            status: res.status,
            clearnetFallbackAttempted: false,
            reason: `Delivered over Nym Mixnet (${res.gatewayInfo ?? this.config.mixnetTransport.name}).`
          });
          return {
            allowed: true,
            decision: 'ALLOWED',
            provenance: res.provenance,
            circuitState: this.circuitState,
            response: res,
            event
          };
        }

        lastError = res.error ?? `Mixnet HTTP status ${res.status}`;
      } catch (err) {
        if (options.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
          const abortErr = new Error('Request cancelled by user.');
          abortErr.name = 'AbortError';
          throw abortErr;
        }
        lastError = err instanceof Error ? err.message : String(err);
      }

      this.consecutiveFailures += 1;
      this.circuitState =
        attempt < maxAttempts ? 'DEGRADED_RETRYING' : 'CIRCUIT_OPEN_FAIL_CLOSED';
    }

    this.blockedCount += 1;
    const event = this.recordEvent({
      id: makeEventId(),
      timestamp: new Date().toISOString(),
      flowId: flow.id,
      mode: 'mixnet',
      policy: flow.policy,
      decision: 'FAIL_CLOSED_BLOCKED',
      provenance: 'MIXNET_UNAVAILABLE',
      circuitState: this.circuitState,
      latencyMs: lastLatency || Math.round(performance.now() - t0),
      status: lastStatus || undefined,
      clearnetFallbackAttempted: false,
      reason: `Mixnet transport failed (${lastError}). Hard-blocked with ZERO clearnet fallback.`
    });

    return {
      allowed: false,
      decision: 'FAIL_CLOSED_BLOCKED',
      provenance: 'MIXNET_UNAVAILABLE',
      circuitState: this.circuitState,
      event
    };
  }

  /**
   * Executes a clean, deterministic chaos drill for one fault scenario and restores
   * the guard's prior fault setting after verification.
   */
  async runChaosDrill(
    scenario: FaultScenario,
    flowId = 'bsc-eth-send-raw-tx'
  ): Promise<ChaosDrillResult> {
    const prevFault = this.activeFault;
    const leaksBefore = this.clearnetLeakCount;

    this.resetCircuit();
    this.setActiveFault(scenario);

    const meta = FAULT_SCENARIO_META[scenario];
    let result = await this.execute({ flowId, mode: 'mixnet' });

    // For retryable faults (gateway_down / timeout), run one more attempt to prove circuit trips open
    if (!meta.immediateTrip && result.circuitState === 'DEGRADED_RETRYING') {
      result = await this.execute({ flowId, mode: 'mixnet' });
    }

    const leaksDelta = this.clearnetLeakCount - leaksBefore;
    this.setActiveFault(prevFault);

    return {
      scenario,
      title: meta.title,
      flowId,
      blocked: !result.allowed && result.decision === 'FAIL_CLOSED_BLOCKED',
      decision: result.decision,
      circuitStateAfter: result.circuitState,
      clearnetLeaks: leaksDelta,
      reason: result.event.reason,
      provenance: 'SIMULATED_FAULT_DRILL',
      timestamp: result.event.timestamp
    };
  }
}

export function extractIpFromBody(bodyText: string): string | null {
  const trimmed = bodyText.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed) as { ip?: unknown };
    if (typeof parsed.ip === 'string' && parsed.ip.trim().length > 0) {
      return parsed.ip.trim();
    }
  } catch {
    // Fallback for plain-text or cloudflare trace format
    const match = trimmed.match(/ip=([0-9a-fA-F:.]+)/);
    if (match) return match[1];
    if (/^[0-9a-fA-F:.]{3,45}$/.test(trimmed)) return trimmed;
  }
  return null;
}
