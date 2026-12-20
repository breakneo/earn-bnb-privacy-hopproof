import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { cmdVerifyReport } from '../src/cli.js';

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
});
