// bench:render can load the shared TTI workload without importing the other providers' SDKs.
import '../src/env.js';
import { renderTtiProvider } from './render-tti.js';
import { createTtiConfig } from './tti-workload.js';

export { beforeExit, task } from './tti-workload.js';

export const config = createTtiConfig([renderTtiProvider]);
