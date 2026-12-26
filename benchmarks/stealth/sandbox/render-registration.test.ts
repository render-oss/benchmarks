import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { providers as legacyProviders } from '../../sandbox/providers.js';
import { providers as compositeProviders } from '../composite/providers.js';
import { providers as reliabilityProviders } from './sandbox-reliability.providers.js';
import { getCiSandboxOptions } from './resource-options.js';
import { getSandboxOptionsWithResources } from './sizes.js';
import { OCI_PARTICIPANTS } from './oci-tti.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const sandboxDir = path.join(root, 'benchmarks/stealth/sandbox');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');

function renderParticipant(participants: { name: string; requiredEnvVars: string[] }[], label: string) {
  const matches = participants.filter((p) => p.name === 'render');
  assert.equal(matches.length, 1, `${label}: Render must participate exactly once`);
  assert.deepEqual(matches[0].requiredEnvVars, ['RENDER_API_KEY', 'RENDER_WORKSPACE_ID'], label);
  return matches[0];
}

async function main() {
  renderParticipant(legacyProviders, 'legacy TTI / DAX / capabilities');
  renderParticipant(reliabilityProviders, 'reliability');
  assert.deepEqual(compositeProviders.find((p) => p.name === 'render')?.categories, ['sandbox']);

  const workflowNames: Record<string, string> = {
    cpu: 'sandbox-cpu',
    'filesystem-snapshot': 'filesystem-snapshot',
    'oci-tti': 'oci-tti',
    'os-capabilities': 'os-capabilities',
    rootfs: 'sandbox-rootfs',
    volumes: 'sandbox-volumes',
  };

  function checkWorkflowMatrix(workflow: string, label: string) {
    if (/^ +list: \$\{\{ steps\.list\.outputs\.list \}\}$/m.test(workflow)) {
      const job = workflow.match(/^  providers:\n((?: {4}.*\n)+)/m)?.[1];
      assert.ok(job && job.includes('list: ${{ steps.list.outputs.list }}'), label);
      assert.match(workflow, /^ +provider: \$\{\{ fromJSON\(needs\.providers\.outputs\.list\) \}\}$/m, label);
      const script = job.match(/- id: list\n[\s\S]*?run: \|\n((?: {10}.*\n)+)/)?.[1];
      assert.ok(script, label);
      const dir = mkdtempSync(path.join(tmpdir(), 'provider-list-'));
      try {
        const providers = (picked: string): string[] => {
          const output = path.join(dir, picked || 'default');
          execFileSync('bash', ['-eo', 'pipefail', '-c', script], {
            cwd: root,
            env: { PATH: process.env.PATH, PICKED: picked, GITHUB_OUTPUT: output },
          });
          const line = readFileSync(output, 'utf8').trim();
          assert.match(line, /^list=/, label);
          return JSON.parse(line.slice('list='.length));
        };
        assert.equal(providers('').filter((p) => p === 'render').length, 1, label);
        assert.deepEqual(providers('render'), ['render'], label);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
      return;
    }
    const command = workflow.match(/node -e "([^"\n]*readFileSync\('benchmarks\/stealth\/sandbox\/providers\.ts'[^"\n]*)"/);
    if (command) {
      const output = execFileSync(process.execPath, ['-e', command[1]], { cwd: root, encoding: 'utf8' });
      const names: string[] = JSON.parse(output.trim().replace(/^providers=/, ''));
      assert.equal(names.filter((p) => p === 'render').length, 1, label);
    } else {
      const source = workflow.split('\n').filter((line) => !line.trimStart().startsWith('#')).join('\n');
      const matrices = [...source.matchAll(/matrix:\n[ \t]+provider:\n((?:[ \t]*(?:-[^\n]*)?\n)+)/g)];
      assert.ok(matrices.some((m) => /^\s+- render\s*$/m.test(m[1])), label);
    }
  }

  function checkWorkflowCredentials(workflow: string, label: string) {
    if (workflow.includes('vault-keys.sh')) {
      assert.ok(
        workflow.includes('vault-keys.sh benchmarks/stealth/sandbox/providers.ts --provider "${{ matrix.provider }}"'),
        `${label}: vault keys must be scoped to the leg's provider`,
      );
      const vaultKeys = (provider: string) => new RegExp(execFileSync('bash', [
        'benchmarks/stealth/scripts/vault-keys.sh',
        'benchmarks/stealth/sandbox/providers.ts',
        '--provider',
        provider,
        'BENCHMARKS_PLATFORM_API_KEY',
      ], { cwd: root, encoding: 'utf8' }));
      assert.match('RENDER_API_KEY=fixture', vaultKeys('render'), label);
      assert.match('RENDER_WORKSPACE_ID=fixture', vaultKeys('render'), label);
      assert.match('RENDER_SANDBOX_GROUP_ID=fixture', vaultKeys('render'), label);
      assert.doesNotMatch('RENDER_API_KEY=fixture', vaultKeys('e2b'), `${label}: other legs must not receive RENDER_API_KEY`);
      return;
    }
    const cases = [...workflow.matchAll(/case "\$PROVIDER" in[\s\S]*?\besac/g)];
    if (cases.length) {
      const keys = execFileSync('bash', ['-e', '-c', `${cases.at(-1)![0]}\nprintf '%s' "\${PROVIDER_KEYS:?}"`], {
        cwd: root,
        encoding: 'utf8',
        env: { ...process.env, PROVIDER: 'render' },
      });
      assert.equal(keys, 'RENDER_API_KEY|RENDER_WORKSPACE_ID|RENDER_SANDBOX_GROUP_ID', label);
    } else {
      assert.match(workflow, /\bRENDER_API_KEY\b/, label);
      assert.match(workflow, /\bRENDER_WORKSPACE_ID\b/, label);
    }
  }

  const benchmarks = readdirSync(sandboxDir).filter((name) => name.endsWith('.bench.ts')).sort();
  for (const file of benchmarks) {
    const { config } = await import(pathToFileURL(path.join(sandboxDir, file)).href);
    renderParticipant(config.participants, file);
    const name = file.replace('.bench.ts', '');
    const workflowPath = `.computesdk/workflows/stealth-${workflowNames[name] ?? name}.yml`;
    const workflow = read(workflowPath);
    if (name !== 'sandbox-reliability') checkWorkflowMatrix(workflow, workflowPath);
    checkWorkflowCredentials(workflow, workflowPath);
    if (name === 'sandbox-soak') {
      const renderSoak = config.participants.find((p: { name: string }) => p.name === 'render');
      assert.equal(renderSoak.sandboxOptions?.idleTimeoutSeconds, 0, 'sandbox-soak must disable Render idle suspension');
    }
    if (name === 'oci-tti') {
      const source = workflow.split('\n').filter((line) => !line.trimStart().startsWith('#')).join('\n');
      const matrices = [...source.matchAll(/matrix:\n[ \t]+provider:\n((?:[ \t]*(?:-[^\n]*)?\n)+)/g)];
      assert.equal(matrices.length, 2, 'stealth-oci-tti.yml should have both materialize and bench matrices');
      for (const m of matrices) {
        assert.match(m[1], /^\s+- render\s*$/m, 'stealth-oci-tti.yml: render must appear in both materialize and bench matrices');
      }
      const cases = [...workflow.matchAll(/case "\$PROVIDER" in[\s\S]*?\besac/g)];
      assert.equal(cases.length, 2, 'stealth-oci-tti.yml should have both materialize and bench PROVIDER_KEYS cases');
      for (const c of cases) {
        const keys = execFileSync('bash', ['-e', '-c', `${c[0]}\nprintf '%s' "\${PROVIDER_KEYS:?}"`], {
          cwd: root,
          encoding: 'utf8',
          env: { ...process.env, PROVIDER: 'render' },
        });
        assert.equal(keys, 'RENDER_API_KEY|RENDER_WORKSPACE_ID|RENDER_SANDBOX_GROUP_ID', 'stealth-oci-tti.yml PROVIDER_KEYS');
      }
    }
  }

  for (const name of ['sandbox-tti-benchmarks', 'sandbox-dax-benchmarks']) {
    const file = `.github/workflows/${name}.yml`;
    const workflow = read(file);
    checkWorkflowMatrix(workflow, file);
    checkWorkflowCredentials(workflow, file);
  }
  checkWorkflowMatrix(read('.computesdk/workflows/stealth-provider-weekly-composite.yml'), 'weekly composite');

  const daily = JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', 'benchmarks/scripts/daily/build-daily-matrix.mjs'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, PROVIDER_FILTER: 'render', BENCHMARK_FILTER: 'all', RUN_MODE: 'schedule' },
  }));
  assert.deepEqual(daily.include.map((p: { kind: string; provider: string }) => [p.kind, p.provider]), [
    ['sandbox', 'render'], ['dax', 'render'],
  ]);

  const expectedPlans = { small: '1c-2g', medium: '2c-4g', large: '4c-8g', xlarge: '8c-16g' } as const;
  for (const [size, plan] of Object.entries(expectedPlans)) {
    const options = getSandboxOptionsWithResources('render', undefined, size as keyof typeof expectedPlans)!;
    assert.equal(options.plan, plan, size);
  }
  const workload = getCiSandboxOptions('render', undefined, 3_600_000);
  assert.equal(workload.plan, '8c-16g');
  assert.equal(workload.timeout, 3_600_000);
  const deadline = getCiSandboxOptions('render', undefined, 240_000, 'deadline');
  assert.equal(deadline.timeout, 240_000);

  assert.equal(OCI_PARTICIPANTS.render.mechanism, 'template');
  assert.equal(OCI_PARTICIPANTS.render.resolve({}), null);
  assert.deepEqual(OCI_PARTICIPANTS.render.resolve({ artifacts: { render: { ref: 'sbb-fixture' } } }), {
    sandboxOptions: { image: 'sbb-fixture' },
    imageRef: 'sbb-fixture',
    materializeMs: undefined,
  });

  console.log(`Render registration passed: ${benchmarks.length} sandbox suites, legacy workflows, daily matrix, resource tiers, OCI TTI, and weekly composite`);
}

await main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
