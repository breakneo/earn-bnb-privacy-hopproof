#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
  DirectBaselineTransport,
  FailClosedGuard,
  isValidNymGatewayId,
  isValidNymIprAddress,
  listFlows,
  NymMixnetTransport,
  pickHealthyNymGateway,
  renderRoutingReportMarkdown,
  runFullRoutingAudit,
  verifySignedRoutingReport,
  type NymTlsMode,
  type RoutingAuditReport
} from '@hopproof/core';

function printHelp(): void {
  console.log(`HopProof CLI — Fail-Closed Nym Mixnet Routing Auditor for BNB Chain

Usage:
  hopproof flows [--json]
      Print the complete BNB Testnet / opBNB / Greenfield flow classification matrix.

  hopproof gateways [options]
      Probe Nym mainnet entry gateways from the official directory API and rank live nodes.

      Options:
        --tls-mode <auto|wss|ws>   Gateway WebSocket transport probe mode (default: auto)
        --max <n>                  Max gateway candidates to probe (default: 8)
        --json                     Output JSON report

  hopproof audit [options]
      Run Echo IP baseline, optional live Nym Mixnet probe, 4 fail-closed chaos drills,
      and multi-flow latency benchmarks; export SHA-256 verified JSON & Markdown reports.

      Options:
        --live-nym                 Attempt live @nymproject/mix-fetch tunnel (default: true)
        --no-live-nym              Skip live Nym tunnel connection attempt
        --preferred-gateway <id>   Pin Nym entry gateway Base58 ed25519 identity key
        --preferred-ipr <addr>     Pin Nym exit IPR address (<id>.<enc>@<gateway>)
        --tls-mode <auto|wss|ws>   Entry gateway WebSocket TLS mode (default: auto)
        --no-auto-pick-gateway     Skip pre-connect directory health probing
        --samples <n>              Samples per flow (default: 3)
        --timeout-ms <ms>          Nym tunnel connect timeout in ms (default: 45000)
        --request-timeout-ms <ms>  Per-request Mixnet timeout in ms (default: 35000)
        --redact-direct-ip         Mask runner's direct clearnet egress IP in exported reports
        --debug-nym                Enable verbose smolmix debug logging
        --out-json <path>          Output JSON report path
        --out-md <path>            Output Markdown report path

  hopproof verify-report <report.json>
      Recompute canonical SHA-256 digest and verify report integrity.
`);
}

function hasHelpFlag(args: string[]): boolean {
  return args.includes('--help') || args.includes('-h');
}

function printSubcommandHelp(command: 'flows' | 'gateways' | 'audit' | 'verify-report'): void {
  switch (command) {
    case 'flows':
      console.log(`Usage: hopproof flows [--json]

Print the complete BNB Testnet / opBNB / Greenfield flow classification matrix.

Options:
  --json         Output flow definitions as formatted JSON
  -h, --help     Show this help message
`);
      return;
    case 'gateways':
      console.log(`Usage: hopproof gateways [options]

Probe Nym mainnet entry gateways from the official directory API and rank live nodes.

Options:
  --tls-mode <auto|wss|ws>   Gateway WebSocket transport probe mode (default: auto)
  --max <n>                  Max gateway candidates to probe (default: 8)
  --json                     Output JSON report
  -h, --help                 Show this help message
`);
      return;
    case 'audit':
      console.log(`Usage: hopproof audit [options]

Run Echo IP baseline, optional live Nym Mixnet probe, 4 fail-closed chaos drills,
and multi-flow latency benchmarks; export SHA-256 verified JSON & Markdown reports.

Options:
  --live-nym                 Attempt live @nymproject/mix-fetch tunnel (default: true)
  --no-live-nym              Skip live Nym tunnel connection attempt
  --preferred-gateway <id>   Pin Nym entry gateway Base58 ed25519 identity key
  --preferred-ipr <addr>     Pin Nym exit IPR address (<id>.<enc>@<gateway>)
  --tls-mode <auto|wss|ws>   Entry gateway WebSocket TLS mode (default: auto)
  --no-auto-pick-gateway     Skip pre-connect directory health probing
  --samples <n>              Samples per flow (default: 3)
  --timeout-ms <ms>          Nym tunnel connect timeout in ms (default: 45000)
  --request-timeout-ms <ms>  Per-request Mixnet timeout in ms (default: 35000)
  --redact-direct-ip         Mask runner's direct clearnet egress IP in exported reports
  --debug-nym                Enable verbose smolmix debug logging
  --out-json <path>          Output JSON report path
  --out-md <path>            Output Markdown report path
  -h, --help                 Show this help message
`);
      return;
    case 'verify-report':
      console.log(`Usage: hopproof verify-report <report.json>

Recompute canonical SHA-256 digest and strictly validate report top-level schema
(allowed top-level keys: payload, integrity).

Options:
  -h, --help     Show this help message
`);
      return;
  }
}

function getArgValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

function parseTlsMode(raw: string | undefined): NymTlsMode | null {
  if (raw === undefined) return 'auto';
  if (raw === 'auto' || raw === 'wss' || raw === 'ws') return raw;
  return null;
}

async function cmdFlows(args: string[]): Promise<number> {
  if (hasHelpFlag(args)) {
    printSubcommandHelp('flows');
    return 0;
  }
  const flows = listFlows();
  if (args.includes('--json')) {
    console.log(JSON.stringify(flows, null, 2));
    return 0;
  }

  console.log('\nHopProof Flow Classification Matrix');
  console.log('='.repeat(100));
  console.log(
    `${'FLOW ID'.padEnd(28)} ${'DOMAIN'.padEnd(20)} ${'POLICY'.padEnd(30)} ${'SENSITIVITY'.padEnd(12)} BASELINE?`
  );
  console.log('-'.repeat(100));
  for (const f of flows) {
    console.log(
      `${f.id.padEnd(28)} ${f.domain.padEnd(20)} ${f.policy.padEnd(30)} ${f.sensitivity.padEnd(12)} ${f.allowBaselineBenchmark ? 'audit-only' : 'never'}`
    );
  }
  console.log('-'.repeat(100));
  console.log(`Total classified flows: ${flows.length}\n`);
  return 0;
}

async function cmdGateways(args: string[]): Promise<number> {
  if (hasHelpFlag(args)) {
    printSubcommandHelp('gateways');
    return 0;
  }
  const tlsMode = parseTlsMode(getArgValue(args, '--tls-mode'));
  if (!tlsMode) {
    console.error('Error: --tls-mode must be one of auto, wss, or ws.');
    return 1;
  }
  const maxCandidates = Math.max(
    1,
    Math.min(20, Number(getArgValue(args, '--max') ?? '8') || 8)
  );

  const report = await pickHealthyNymGateway({
    tlsMode,
    maxCandidates,
    probeTimeoutMs: 4000
  });

  if (args.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
    return report.recommended ? 0 : 1;
  }

  console.log('\nHopProof Nym Gateway Health Picker');
  console.log('='.repeat(104));
  console.log(
    `Directory nodes: ${report.totalDirectoryNodes} | Eligible (>=95% perf): ${report.eligibleNodes} | Probed: ${report.probedCount} | WSS OK: ${report.wssReachableCount} | WS OK: ${report.wsReachableCount}`
  );
  console.log('-'.repeat(104));
  for (const c of report.candidates) {
    const status = c.reachable
      ? `OK (${c.protocol.toUpperCase()} v${c.protocolVersion ?? '?'}, ${c.rttMs}ms)`
      : `FAIL (${c.error ?? 'unreachable'})`;
    console.log(
      `${c.identityKey.padEnd(46)} ${c.role.padEnd(13)} perf=${c.performance.toFixed(2)} ${status}`
    );
  }
  console.log('-'.repeat(104));
  console.log(`Recommendation: ${report.diagnosticNote}\n`);
  return report.recommended ? 0 : 1;
}

async function cmdAudit(args: string[]): Promise<number> {
  if (hasHelpFlag(args)) {
    printSubcommandHelp('audit');
    return 0;
  }
  const attemptLiveMixnet = !args.includes('--no-live-nym');
  const preferredGateway = getArgValue(args, '--preferred-gateway')?.trim();
  const preferredIpr = getArgValue(args, '--preferred-ipr')?.trim();
  const tlsMode = parseTlsMode(getArgValue(args, '--tls-mode'));
  const autoPickGateway = !args.includes('--no-auto-pick-gateway');
  const redactDirectIp = args.includes('--redact-direct-ip');
  const debugNym = args.includes('--debug-nym');

  if (!tlsMode) {
    console.error('Error: --tls-mode must be one of auto, wss, or ws.');
    return 1;
  }
  if (preferredGateway && !isValidNymGatewayId(preferredGateway)) {
    console.error(
      `Error: invalid --preferred-gateway "${preferredGateway}" (expected Base58 ed25519 identity key).`
    );
    return 1;
  }
  if (preferredIpr && !isValidNymIprAddress(preferredIpr)) {
    console.error(
      `Error: invalid --preferred-ipr "${preferredIpr}" (expected <id>.<enc>@<gateway> Nym address).`
    );
    return 1;
  }

  const samples = Math.max(
    1,
    Math.min(10, Number(getArgValue(args, '--samples') ?? '3') || 3)
  );
  const timeoutMs = Math.max(
    5000,
    Number(getArgValue(args, '--timeout-ms') ?? '45000') || 45_000
  );
  const requestTimeoutMs = Math.max(
    5000,
    Number(getArgValue(args, '--request-timeout-ms') ?? '35000') || 35_000
  );
  const outJson = getArgValue(args, '--out-json');
  const outMd = getArgValue(args, '--out-md');

  const nymTransport = new NymMixnetTransport({
    connectTimeoutMs: timeoutMs,
    iprAttemptTimeoutMs: Math.min(25_000, timeoutMs),
    iprMaxAttempts: 3,
    preferredGateway,
    preferredIpr,
    tlsMode,
    autoPickGateway,
    debug: debugNym
  });
  const baselineTransport = new DirectBaselineTransport();
  const guard = new FailClosedGuard({
    mixnetTransport: nymTransport,
    baselineTransport
  });

  console.log(
    `[hopproof] Starting routing audit (samples=${samples}, liveNym=${attemptLiveMixnet}, tlsMode=${tlsMode}, timeoutMs=${timeoutMs}, requestTimeoutMs=${requestTimeoutMs})...`
  );

  const report = await runFullRoutingAudit({
    guard,
    nymTransport,
    runtime: 'node',
    attemptLiveMixnet,
    samplesPerFlow: samples,
    mixnetConnectTimeoutMs: timeoutMs,
    mixnetRequestTimeoutMs: requestTimeoutMs,
    redactDirectIp,
    onProgress: (msg) => console.log(`[hopproof] ${msg}`)
  });

  await nymTransport.disconnect();

  const md = renderRoutingReportMarkdown(report);
  const jsonText = `${JSON.stringify(report, null, 2)}\n`;

  if (outJson) {
    const absJson = resolve(outJson);
    await mkdir(dirname(absJson), { recursive: true });
    await writeFile(absJson, jsonText, 'utf8');
    console.log(`[hopproof] JSON report written -> ${absJson}`);
  }

  if (outMd) {
    const absMd = resolve(outMd);
    await mkdir(dirname(absMd), { recursive: true });
    await writeFile(absMd, md, 'utf8');
    console.log(`[hopproof] Markdown report written -> ${absMd}`);
  }

  if (!outJson && !outMd) {
    console.log('\n' + md);
  }

  console.log(
    `[hopproof] Audit complete. SHA-256=${report.integrity.sha256} | Fail-Closed Leaks=${report.payload.failClosedVerification.totalClearnetLeaks} | NymStatus=${report.payload.environment.nymStatus} | IpSeparated=${String(report.payload.echoIp.ipSeparated)}`
  );
  return 0;
}

export async function cmdVerifyReport(args: string[]): Promise<number> {
  if (hasHelpFlag(args)) {
    printSubcommandHelp('verify-report');
    return 0;
  }

  const target = args[0];
  if (!target) {
    console.error('Error: missing <report.json> path. Usage: hopproof verify-report <report.json>');
    return 1;
  }

  const resolvedPath = resolve(target);
  let raw: string;
  try {
    raw = await readFile(resolvedPath, 'utf8');
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT') {
      console.error(`Error: report file not found: ${target}`);
    } else if (code === 'EISDIR') {
      console.error(`Error: expected a JSON report file, got directory: ${target}`);
    } else {
      console.error(
        `Error: unable to read report file "${target}" (${err instanceof Error ? err.message : String(err)})`
      );
    }
    return 1;
  }

  let parsed: RoutingAuditReport;
  try {
    parsed = JSON.parse(raw) as RoutingAuditReport;
  } catch {
    console.error(`Error: "${target}" is not valid JSON.`);
    return 1;
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    Array.isArray(parsed) ||
    !parsed.payload ||
    typeof parsed.payload !== 'object' ||
    !parsed.integrity ||
    typeof parsed.integrity.sha256 !== 'string'
  ) {
    console.error(
      `Error: "${target}" is missing required HopProof report fields (payload / integrity.sha256).`
    );
    return 1;
  }

  const result = await verifySignedRoutingReport(parsed);

  if (result.valid) {
    console.log(`VERIFIED OK`);
    console.log(`SHA-256: ${result.actualSha256}`);
    console.log(`Generated At: ${parsed.payload.generatedAt}`);
    console.log(`Nym Status: ${parsed.payload.environment.nymStatus}`);
    console.log(`IP Separated: ${String(parsed.payload.echoIp.ipSeparated)}`);
    console.log(
      `Fail-Closed Leaks: ${parsed.payload.failClosedVerification.totalClearnetLeaks}`
    );
    return 0;
  }

  if (result.unexpectedTopLevelKeys && result.unexpectedTopLevelKeys.length > 0) {
    console.error(
      `VERIFICATION FAILED (unexpected top-level keys: ${result.unexpectedTopLevelKeys.join(', ')}; allowed: payload, integrity)`
    );
    return 1;
  }

  console.error(`VERIFICATION FAILED (integrity mismatch!)`);
  console.error(`Expected: ${result.expectedSha256}`);
  console.error(`Actual:   ${result.actualSha256}`);
  return 1;
}

export async function runCli(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  switch (command) {
    case 'flows':
      return cmdFlows(rest);
    case 'gateways':
      return cmdGateways(rest);
    case 'audit':
      return cmdAudit(rest);
    case 'verify-report':
      return cmdVerifyReport(rest);
    case '--help':
    case '-h':
    case undefined:
      printHelp();
      return 0;
    default:
      console.error(`Unknown command: ${command}`);
      printHelp();
      return 1;
  }
}

const isEntrypoint =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  runCli(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error('[hopproof] Fatal error:', err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
