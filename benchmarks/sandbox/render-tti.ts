import { Render, type SandboxCreateInput } from '@renderinc/sdk';
import type { ProviderConfig, TtiSandbox } from './types.js';

const snapshotId = process.env.RENDER_SANDBOX_SNAPSHOT_ID;

export const renderTtiProvider = {
  name: 'render',
  requiredEnvVars: [
    'RENDER_API_KEY', 'RENDER_WORKSPACE_ID', 'RENDER_SANDBOX_GROUP_ID',
    snapshotId ? 'RENDER_SANDBOX_SNAPSHOT_ID' : 'RENDER_SANDBOX_IMAGE_ID',
  ],
  sandboxOptions: {
    sandboxGroupId: process.env.RENDER_SANDBOX_GROUP_ID,
    ...(snapshotId ? { snapshotId } : { image: process.env.RENDER_SANDBOX_IMAGE_ID }),
    timeoutSeconds: 300,
    networkPolicy: { type: 'deny-all' },
  } satisfies SandboxCreateInput,
  createCompute() {
    const sandboxes = new Render().sandboxes;
    return {
      sandbox: {
        async create(options: SandboxCreateInput): Promise<TtiSandbox> {
          // The first exec waits for a creating sandbox to become connectable.
          const { id } = await sandboxes.create(options);
          return {
            sandboxId: id,
            async runCommand(command) {
              const started = performance.now();
              const output = { stdout: '', stderr: '' };
              const events = await sandboxes.exec(id, command);
              for await (const event of events) {
                if (event.type === 'exit') {
                  return { ...output, exitCode: event.exit_code, durationMs: performance.now() - started };
                }
                output[event.stream] += event.data;
              }
              throw new Error(`Render sandbox ${id} command ended without an exit status`);
            },
            destroy: () => sandboxes.terminate(id),
          };
        },
      },
    };
  },
} satisfies ProviderConfig;
