
/**
 * Sandbox time-to-interactive benchmark. TTI = sandbox create through the
 * first command (`node -v`) succeeding, excluding destroy. Declarative —
 * exports `config` + `task`; `bench run` owns the entrypoint.
 *
 * Burst shape only: --concurrency N opens all slots at once, launching that
 * many real sandboxes simultaneously — raise N deliberately.
 *
 *   bench run benchmarks/sandbox/tti.bench.ts --iterations 10 --concurrency 10 --provider e2b,modal
 *
 * To rank providers against each other, run each provider with the same
 * `--run-key`: they get-or-create one shared run and each claims its own worker.
 *
 *   bench run benchmarks/sandbox/tti.bench.ts --provider e2b   --run-key "$GITHUB_RUN_ID"
 *   bench run benchmarks/sandbox/tti.bench.ts --provider modal --run-key "$GITHUB_RUN_ID"
 *
 * Sequential and staggered shapes were retired (2026-08-11): results/sequential_tti
 * and results/staggered_tti keep their historic data but are no longer written to.
 */
import '../src/env.js';
import { selectProviders } from '../scripts/provider-selection.js';
import { providers } from './providers.js';
import { renderTtiProviders } from './render-tti.js';
import { createTtiConfig } from './tti-workload.js';
import type { ProviderConfig } from './types.js';

export { beforeExit } from './render-tti.js';
export { task } from './tti-workload.js';

export const config = createTtiConfig(selectProviders<ProviderConfig>([...providers, ...renderTtiProviders]));
