export const BLOCKED_PAGE = '/blocked/blocked.html';

/** Match patterns for a domain and all its subdomains. */
export function originsFor(site: string): string[] {
  return [`*://${site}/*`, `*://*.${site}/*`];
}

/**
 * The ones the browser will not let us block: access was denied, taken back, or given only on another device (the list
 * travels between devices, the permission does not).
 */
export async function closedSites(sites: readonly string[]): Promise<string[]> {
  const open = await Promise.all(sites.map((site) => chrome.permissions.contains({ origins: originsFor(site) })));
  return sites.filter((_, i) => !open[i]);
}

/** Asks the browser for access. It must be called within the click, before any other await. */
export async function askAccess(sites: readonly string[]): Promise<boolean> {
  try {
    return await chrome.permissions.request({ origins: sites.flatMap(originsFor) });
  } catch {
    return false;
  }
}

/** Access was given or taken back, here or in the settings of the browser. */
export function onAccess(cb: () => void): void {
  chrome.permissions.onAdded.addListener(cb);
  chrome.permissions.onRemoved.addListener(cb);
}

/** Replaces all dynamic rules with one redirect rule per blocked site. */
export async function applyBlocking(sites: string[]): Promise<void> {
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  // Redirects need host access; sites without it are skipped instead of failing all rules. The pages say which ones.
  const closed = await closedSites(sites);
  const allowed = sites.filter((site) => !closed.includes(site));
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map((r) => r.id),
    addRules: allowed.map((site, i) => ({
      id: i + 1,
      priority: 1,
      // Keep the original URL after "#" so the person can return to it once the session ends.
      action: {
        type: 'redirect',
        redirect: { regexSubstitution: `${chrome.runtime.getURL(BLOCKED_PAGE)}#\\0` },
      },
      condition: {
        regexFilter: `^https?://([^/]*\\.)?${escapeRegex(site)}([/:?#].*)?$`,
        requestDomains: [site],
        resourceTypes: ['main_frame'],
      },
    })),
  });
  await sendOpenTabsToBlockedPage(allowed);
}

export async function clearBlocking(): Promise<void> {
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  if (existing.length === 0) return;
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: existing.map((r) => r.id) });
}

/** A tab can close, or refuse to move, right then: it is left alone, and the session goes on. */
async function sendOpenTabsToBlockedPage(sites: string[]): Promise<void> {
  if (sites.length === 0) return;
  const tabs = await chrome.tabs.query({ url: sites.flatMap(originsFor) });
  const target = chrome.runtime.getURL(BLOCKED_PAGE);
  await Promise.allSettled(
    tabs
      .filter((t) => t.id !== undefined)
      .map((t) => chrome.tabs.update(t.id!, { url: `${target}#${t.url ?? ''}` })),
  );
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
