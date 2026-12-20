#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
  DirectBaselineTransport,
  FailClosedGuard,
  listFlows,
  NymMixnetTransport,
  renderRoutingReportMarkdown,
  runFullRoutingAudit,
  verifySignedRoutingReport,
  type RoutingAuditReport
} from '@hopproof/core';

function printHelp(): void {
  console.log(`HopProof CLI — Fail-Closed Nym Mixnet Routing Auditor for BNB Chain

Usage:
  hopproof flows [--json]
      Print the complete BNB Testnet / opBNB / Greenfield flow classification matrix.

  hopproof audit [options]
      Run Echo IP baseline, optional live Nym Mixnet probe, 4 fail-closed chaos drills,
      and multi-flow latency benchmarks; export SHA-256 verified JSON & Markdown reports.

      Options:
        --live-nym             Attempt live @nymproject/mix-fetch tunnel (default: true)
        --no-live-nym          Skip live Nym tunnel connection attempt
        --samples <n>          Samples per flow (default: 3)
        --timeout-ms <ms>      Nym tunnel connect timeout in ms (default: 12000)
        --out-json <path>      Output JSON report path
        --out-md <path>        Output Markdown report path

  hopproof verify-report <report.json>
      Recompute canonical SHA-256 digest and verify report integrity.
`);
}

function getArgValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

async function cmdFlows(args: string[]): Promise<number> {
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

async function cmdAudit(args: string[]): Promise<number> {
  const attemptLiveMixnet = !args.includes('--no-live-nym');
  const samples = Math.max(
    1,
    Math.min(10, Number(getArgValue(args, '--samples') ?? '3') || 3)
  );
  const timeoutMs = Math.max(
    3000,
    Number(getArgValue(args, '--timeout-ms') ?? '12000') || 12_000
  );
  const outJson = getArgValue(args, '--out-json');
  const outMd = getArgValue(args, '--out-md');

  const nymTransport = new NymMixnetTransport({
    connectTimeoutMs: timeoutMs,
    iprAttemptTimeoutMs: Math.min(8000, timeoutMs),
    iprMaxAttempts: 2
  });
  const baselineTransport = new DirectBaselineTransport();
  const guard = new FailClosedGuard({
    mixnetTransport: nymTransport,
    baselineTransport
  });

  console.log(
    `[hopproof] Starting routing audit (samples=${samples}, liveNym=${attemptLiveMixnet}, timeoutMs=${timeoutMs})...`
  );

  const report = await runFullRoutingAudit({
    guard,
    nymTransport,
    runtime: 'node',
    attemptLiveMixnet,
    samplesPerFlow: samples,
    mixnetConnectTimeoutMs: timeoutMs,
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
    `[hopproof] Audit complete. SHA-256=${report.integrity.sha256} | Fail-Closed Leaks=${report.payload.failClosedVerification.totalClearnetLeaks} | NymStatus=${report.payload.environment.nymStatus}`
  );
  return 0;
}

async function cmdVerifyReport(args: string[]): Promise<number> {
  const target = args[0];
  if (!target) {
    console.error('Error: missing <report.json> path.');
    return 1;
  }
  const raw = await readFile(resolve(target), 'utf8');
  const parsed = JSON.parse(raw) as RoutingAuditReport;
  const result = await verifySignedRoutingReport(parsed);

  if (result.valid) {
    console.log(`VERIFIED OK`);
    console.log(`SHA-256: ${result.actualSha256}`);
    console.log(`Generated At: ${parsed.payload.generatedAt}`);
    console.log(
      `Fail-Closed Leaks: ${parsed.payload.failClosedVerification.totalClearnetLeaks}`
    );
    return 0;
  }

  console.error(`VERIFICATION FAILED (integrity mismatch!)`);
  console.error(`Expected: ${result.expectedSha256}`);
  console.error(`Actual:   ${result.actualSha256}`);
  return 1;
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  let exitCode = 0;

  switch (command) {
    case 'flows':
      exitCode = await cmdFlows(rest);
      break;
    case 'audit':
      exitCode = await cmdAudit(rest);
      break;
    case 'verify-report':
      exitCode = await cmdVerifyReport(rest);
      break;
    case '--help':
    case '-h':
    case undefined:
      printHelp();
      exitCode = 0;
      break;
    default:
      console.error(`Unknown command: ${command}`);
      printHelp();
      exitCode = 1;
  }

  process.exit(exitCode);
}

main().catch((err) => {
  console.error('[hopproof] Fatal error:', err);
  process.exit(1);
});
