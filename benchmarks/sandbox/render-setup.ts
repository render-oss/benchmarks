// Prepares the Render fixtures for the TTI benchmark and prints their environment variables.
// It finds or creates the Oregon sandbox group "tti-benchmark", imports node:26, and captures
// a runtime snapshot of an idle sandbox from that image. Requires RENDER_API_KEY and
// RENDER_WORKSPACE_ID.
import '../src/env.js';
import { Render } from '@renderinc/sdk';

const groupName = 'tti-benchmark';
const imageName = 'node-26';
const imageSource = 'docker.io/library/node:26';

const sandboxes = new Render().sandboxes;

async function findOrCreateGroup() {
  let cursor: string | undefined;
  do {
    const page = await sandboxes.listGroups({ limit: 100, cursor });
    const match = page.find(({ sandboxGroup }) => sandboxGroup.name === groupName);
    if (match) return match.sandboxGroup;
    cursor = page.length === 100 ? page[page.length - 1].cursor : undefined;
  } while (cursor);
  return sandboxes.createGroup({ name: groupName, region: 'oregon' });
}

const group = await findOrCreateGroup();
console.error(`Sandbox group ${group.id} (${group.name}, ${group.region})`);

const imported = await sandboxes.images.import({ sandboxGroupId: group.id, name: imageName, source: imageSource });
const image = await sandboxes.images.waitUntilReady({ sandboxGroupId: group.id, imageId: imported.id });
console.error(`Image ${image.id} from ${imageSource}`);

const base = await sandboxes.create({ sandboxGroupId: group.id, image: image.id, timeoutSeconds: 600 });
let snapshotId: string;
try {
  await sandboxes.waitUntilRunning(base.id);
  const snapshot = await sandboxes.snapshots.create({ sandboxId: base.id, kind: 'runtime', name: `${imageName}-runtime`, wait: true });
  snapshotId = snapshot.id;
  console.error(`Runtime snapshot ${snapshot.id} of sandbox ${base.id}, expires ${snapshot.expiresAt} unless used again`);
} finally {
  // Report a failed terminate without hiding an earlier error.
  await sandboxes.terminate(base.id).catch((err: unknown) => console.error(`Could not terminate sandbox ${base.id}: ${String(err)}`));
}

console.error('The first bursts from a new snapshot can be slower than later ones. Do a warm-up run before you measure.');
console.log(`RENDER_SANDBOX_GROUP_ID=${group.id}`);
console.log(`RENDER_SANDBOX_IMAGE_ID=${image.id}`);
console.log(`RENDER_SANDBOX_SNAPSHOT_ID=${snapshotId}`);
