import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyBlocking, askAccess, closedSites } from '../src/platform/blocking.js';

/** A browser that gives access only to these sites. */
function browser(allowed: string[]) {
  const rules: { condition: { requestDomains: string[] } }[] = [];
  const has = ({ origins }: { origins: string[] }) => origins.every((o) => allowed.some((site) => o.endsWith(`//${site}/*`) || o.endsWith(`.${site}/*`)));
  Object.assign(globalThis, {
    chrome: {
      permissions: { contains: async (p: { origins: string[] }) => has(p), request: async () => Promise.reject(new Error('no gesture')) },
      declarativeNetRequest: {
        getDynamicRules: async () => [],
        updateDynamicRules: async ({ addRules }: { addRules: typeof rules }) => void rules.push(...addRules),
      },
      runtime: { getURL: (path: string) => `chrome-extension://id${path}` },
      tabs: { query: async () => [], update: async () => undefined },
    },
  });
  return rules;
}

test('sites without access are told apart, in their order', async () => {
  browser(['youtube.com']);
  assert.deepEqual(await closedSites(['reddit.com', 'youtube.com', 'x.com']), ['reddit.com', 'x.com']);
  assert.deepEqual(await closedSites([]), []);
});

test('a site without access never stops the others from being blocked', async () => {
  const rules = browser(['youtube.com', 'x.com']);
  await applyBlocking(['youtube.com', 'reddit.com', 'x.com']);
  assert.deepEqual(rules.map((r) => r.condition.requestDomains), [['youtube.com'], ['x.com']]);
});

test('when the browser refuses to ask, it counts as a no', async () => {
  browser([]);
  assert.equal(await askAccess(['reddit.com']), false);
});
