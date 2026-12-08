import '../src/env.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineBenchmarkConfig, defineTask } from '@benchsdk/runner';
import { drainLateCleanups, withTimeout } from '../src/util/timeout.js';
import { formatError } from '../src/util/error.js';
import { sandboxId } from '../src/util/sandbox-id.js';
import type { ProviderConfig, TtiSandbox } from './types.js';
import { writeSandboxLegacyResults } from './legacy-results.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const CREATE_TIMEOUT_MS = 120_000;
const COMMAND_TIMEOUT_MS = 30_000;
const DESTROY_TIMEOUT_MS = 15_000;

export function createTtiConfig(participants: ProviderConfig[]) {
  return defineBenchmarkConfig({
    benchmarkSlug: `sandbox-tti${process.env.DAILY_BENCH_SLUG ? `-${process.env.DAILY_BENCH_SLUG}` : ''}`,
    benchmarkName: `Sandbox TTI (Burst)${process.env.DAILY_BENCH_NAME ? ` - ${process.env.DAILY_BENCH_NAME}` : ''}`,
    iterations: 2,
    concurrency: 1,
    participants,
    display: {
      steps: [
        { key: 'create', label: 'Create sandbox' },
        { key: 'exec.task', label: 'Run first command' },
        { key: 'destroy', label: 'Destroy sandbox' },
      ],
      overview: { defaultMetric: 'compositeScore', defaultLayout: 'ranking' },
    },
    scoring: {
      metrics: [
        { key: 'ttiMs', unit: 'ms', ceiling: 10000, weights: { median: 0.60, p95: 0.25, p99: 0.15 } },
      ],
    },
    // Legacy JSON labels a burst run 'concurrent' (see merge-results /
    // generate-svg) — that's the shape carrying the wall-clock/ramp fields. The
    // `results/` directory name predates this file and is kept verbatim so the
    // SVG/README pipeline sees no rename.
    onComplete: (outcome) =>
      writeSandboxLegacyResults(outcome.participants, {
        resultsDir: path.resolve(__dirname, '../../results/burst_tti'),
        mode: 'concurrent',
      }),
  });
}

export const task = defineTask<ProviderConfig>(async (ctx) => {
  const { participant, step, measure, log } = ctx;
  const compute = participant.createCompute();

  const createStart = performance.now();
  let sandbox: TtiSandbox | undefined;
  let createMs: number | undefined;
  let ttiMs: number | undefined;

  try {
    sandbox = await step('create', async () => {
      const s = await withTimeout<TtiSandbox>(
        compute.sandbox.create(participant.sandboxOptions),
        participant.timeout ?? CREATE_TIMEOUT_MS,
        'Sandbox creation timed out',
        (s) => s.destroy(),
      );
      createMs = performance.now() - createStart;
      return s;
    });
    if (sandbox === undefined) {
      throw new Error('create step did not return a sandbox');
    }
    const commandSandbox = sandbox;

    const commandStart = performance.now();
    const result = await step('exec.task', async () => {
      const r = await withTimeout(
        commandSandbox.runCommand('node -v'),
        COMMAND_TIMEOUT_MS,
        'First command execution timed out',
      );
      if (r.exitCode !== 0) {
        log('node -v failed', { level: 'error', meta: { exitCode: r.exitCode, stderr: r.stderr ?? null } });
        throw new Error(`Command failed with exit code ${r.exitCode}: ${r.stderr || 'Unknown error'}`);
      }
      if (createMs === undefined) {
        throw new Error('create step did not produce a createMs measurement');
      }
      ttiMs = createMs + (performance.now() - commandStart);
      return r;
    });
    if (ttiMs === undefined) {
      throw new Error('exec.task did not produce a ttiMs measurement');
    }
    measure({ ttiMs });
    log('node -v succeeded', { level: 'info', meta: { version: result.stdout?.trim() ?? null, exitCode: result.exitCode } });
  } finally {
    if (sandbox) {
      await step('destroy', () =>
        withTimeout(sandbox!.destroy(), participant.destroyTimeoutMs ?? DESTROY_TIMEOUT_MS, 'Destroy timeout'),
        { reportConcurrency: false },
      ).catch((err: unknown) => log('destroy failed', { level: 'warn', meta: { error: formatError(err) } }));
      log('sandbox', { level: 'info', meta: { provider: participant.name, sandboxId: sandboxId(sandbox) } });
    }
  }

  if (ttiMs === undefined) {
    throw new Error('exec.task did not produce a ttiMs measurement');
  }
  return { data: { ttiMs } };
});

export const beforeExit = () => drainLateCleanups();
