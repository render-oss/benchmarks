// bench:render can load the shared TTI workload without importing the other providers' SDKs.
import '../src/env.js';
import { renderTtiProviders } from './render-tti.js';
import { createTtiConfig } from './tti-workload.js';

export { beforeExit } from './render-tti.js';
export { task } from './tti-workload.js';

export const config = createTtiConfig(renderTtiProviders);
