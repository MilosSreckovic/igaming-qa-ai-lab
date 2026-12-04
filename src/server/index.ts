import { createApp } from './app.js';
import { enabledBugs } from './bugs.js';

const port = Number(process.env.PORT ?? 3000);
// The test API is on by default (this is a local demo); set TEST_API=off to hide it.
const testApi = process.env.TEST_API !== 'off';

createApp({ testApi }).listen(port, () => {
  console.log(`Nebula Casino demo running at http://localhost:${port} (test API: ${testApi ? 'on' : 'off'})`);
  const bugs = enabledBugs();
  // Only the count is printed, so an AI tester reading the console gets no hints.
  if (bugs.length) console.log(`Seeded bugs enabled: ${bugs.length}`);
});
