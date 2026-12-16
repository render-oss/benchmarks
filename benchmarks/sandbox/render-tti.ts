import { randomUUID } from 'node:crypto';
import { Render, type SandboxCreateInput } from '@renderinc/sdk';
import { drainLateCleanups } from '../src/util/timeout.js';
import type { ProviderConfig, TtiSandbox } from './types.js';

const accessEnvVars = ['RENDER_API_KEY', 'RENDER_WORKSPACE_ID', 'RENDER_SANDBOX_GROUP_ID'];
const sandboxGroupId = process.env.RENDER_SANDBOX_GROUP_ID;
// Every sandbox that this process creates has this name, so that the run can find its own leftovers.
const runName = `tti-benchmark-${randomUUID()}`;

function renderTtiProvider(
  name: string,
  sourceEnvVar: string,
  source: Pick<SandboxCreateInput, 'image'> | Pick<SandboxCreateInput, 'snapshotId'>,
) {
  return {
    name,
    requiredEnvVars: [...accessEnvVars, sourceEnvVar],
    sandboxOptions: {
      sandboxGroupId,
      ...source,
      name: runName,
      timeoutSeconds: 300,
    } satisfies SandboxCreateInput,
    createCompute() {
      const sandboxes = new Render().sandboxes;
      return {
        sandbox: {
          async create(options: SandboxCreateInput): Promise<TtiSandbox> {
            // The first exec waits for a creating sandbox to become connectable.
            const { id } = await sandboxes.create(options);
            // Closes the exec stream of a command that is still running when the sandbox is destroyed.
            const commands = new AbortController();
            return {
              sandboxId: id,
              async runCommand(command) {
                const started = performance.now();
                const result = await sandboxes.exec(id, command, undefined, commands.signal).result();
                return { ...result, durationMs: performance.now() - started };
              },
              async destroy() {
                commands.abort();
                await sandboxes.terminate(id);
              },
            };
          },
        },
      };
    },
  } satisfies ProviderConfig;
}

export const renderTtiProviders = [
  renderTtiProvider('render-image', 'RENDER_SANDBOX_IMAGE_ID', { image: process.env.RENDER_SANDBOX_IMAGE_ID }),
  renderTtiProvider('render-snapshot', 'RENDER_SANDBOX_SNAPSHOT_ID', { snapshotId: process.env.RENDER_SANDBOX_SNAPSHOT_ID }),
];

/**
 * The beforeExit hook for entry points that include the Render participants. It waits for late
 * cleanups, then terminates and reports the sandboxes of this run that are not terminated.
 */
export async function beforeExit(): Promise<void> {
  await drainLateCleanups();
  await terminateLeftoverRenderSandboxes();
}

async function terminateLeftoverRenderSandboxes(): Promise<void> {
  if (accessEnvVars.some((v) => !process.env[v])) return;
  const sandboxes = new Render().sandboxes;
  const leftovers: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await sandboxes.list({
      sandboxGroupId,
      name: runName,
      status: ['creating', 'running', 'suspending', 'suspended', 'resuming', 'errored'],
      limit: 100,
      cursor,
    });
    leftovers.push(...page.map(({ sandbox }) => sandbox.id));
    cursor = page.length === 100 ? page[page.length - 1].cursor : undefined;
  } while (cursor);
  if (leftovers.length === 0) return;

  console.error(`Found ${leftovers.length} Render sandbox(es) of this run that were not terminated: ${leftovers.join(', ')}`);
  const results = await Promise.allSettled(leftovers.map((id) => sandboxes.terminate(id)));
  results.forEach((r, i) => {
    if (r.status === 'rejected') console.error(`Could not terminate ${leftovers[i]}: ${String(r.reason)}`);
  });
}
