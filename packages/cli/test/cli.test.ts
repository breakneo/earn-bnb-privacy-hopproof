import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { cmdVerifyReport, runCli } from '../src/cli.js';

describe('CLI verify-report error handling & integrity', () => {
  it('returns exit code 1 with a clean single-line error when report file is missing (ENOENT)', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const code = await cmdVerifyReport(['does-not-exist-hopproof-report.json']);
      expect(code).toBe(1);
      expect(errSpy).toHaveBeenCalledTimes(1);
      const msg = String(errSpy.mock.calls[0]?.[0] ?? '');
      expect(msg).toContain('report file not found');
      expect(msg).not.toContain('at async');
    } finally {
      errSpy.mockRestore();
    }
  });

  it('verifies the checked-in docs/sample-audit-report.json with exit code 0', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const samplePath = resolve(process.cwd(), 'docs/sample-audit-report.json');
      const code = await cmdVerifyReport([samplePath]);
      expect(code).toBe(0);
      const output = logSpy.mock.calls.map((c) => c.join(' ')).join('\n');
      expect(output).toContain('VERIFIED OK');
      expect(output).toContain(
        'dc15834ad274e6f2af49e518257f3a693a3c9b1418067d565b47b7718541c739'
      );
    } finally {
      logSpy.mockRestore();
    }
  });

  it('rejects reports with unexpected top-level keys (e.g. injected note field) with exit code 1', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const tempDir = await mkdtemp(join(tmpdir(), 'hopproof-cli-test-'));
    try {
      const samplePath = resolve(process.cwd(), 'docs/sample-audit-report.json');
      const raw = JSON.parse(await readFile(samplePath, 'utf8')) as Record<string, unknown>;
      raw.note = 'FAKE_APPROVAL';
      const tamperedPath = join(tempDir, 'tampered-top-level.json');
      await writeFile(tamperedPath, JSON.stringify(raw, null, 2), 'utf8');

      const code = await cmdVerifyReport([tamperedPath]);
      expect(code).toBe(1);
      const errOut = errSpy.mock.calls.map((c) => c.join(' ')).join('\n');
      expect(errOut).toContain('VERIFICATION FAILED');
      expect(errOut).toContain('note');
    } finally {
      errSpy.mockRestore();
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});

describe('CLI subcommand --help / -h guards', () => {
  it('prints usage and exits 0 without network calls for audit, gateways, flows, and verify-report', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      for (const sub of ['audit', 'gateways', 'flows', 'verify-report'] as const) {
        logSpy.mockClear();
        const codeLong = await runCli([sub, '--help']);
        expect(codeLong).toBe(0);
        const outLong = logSpy.mock.calls.map((c) => c.join(' ')).join('\n');
        expect(outLong).toContain(`Usage: hopproof ${sub}`);
        expect(outLong).not.toContain('Starting routing audit');

        logSpy.mockClear();
        const codeShort = await runCli([sub, '-h']);
        expect(codeShort).toBe(0);
        const outShort = logSpy.mock.calls.map((c) => c.join(' ')).join('\n');
        expect(outShort).toContain(`Usage: hopproof ${sub}`);
      }
      expect(errSpy).not.toHaveBeenCalled();
    } finally {
      logSpy.mockRestore();
      errSpy.mockRestore();
    }
  });
});
