import { mock } from 'node:test';
import type { AppData, Command, Settings } from '../src/core/types.js';
import type { Snapshot } from '../src/shared/snapshot.js';

/**
 * A browser in memory, with the parts of `chrome.*` the background uses. It keeps what a real one keeps when it closes
 * (storage, rules and alarms), and its clock moves only when a test says so.
 */

type Listener = (...args: never[]) => unknown;
type Values = Map<string, unknown>;
const MINUTE = 60_000;

/** An event of the browser. Its listeners go away when it closes, with the background that added them. */
function event() {
  let listeners: Listener[] = [];
  return {
    addListener: (cb: Listener) => void listeners.push(cb),
    removeListener: (cb: Listener) => void (listeners = listeners.filter((l) => l !== cb)),
    fire: (...args: unknown[]) => listeners.map((l) => l(...(args as never[]))),
    clear: () => void (listeners = []),
  };
}

/** Lets everything that is on its way finish. Asking for a snapshot would also move the session, and hide a mistake. */
async function settle(): Promise<void> {
  for (let i = 0; i < 40; i++) await new Promise((done) => setImmediate(done));
}

let loads = 0;

export interface Options {
  /** Shared by the devices of one person. */
  sync?: Values;
  /** Sites the browser gives access to. */
  access?: string[];
  tabs?: { id: number; url: string }[];
  /** Chrome has a hidden page for the music; Firefox does not. */
  hiddenPage?: boolean;
}

export class Browser {
  readonly local: Values = new Map();
  readonly sync: Values;
  readonly access: Set<string>;
  readonly tabs: { id: number; url: string }[];
  readonly alarms = new Map<string, { when: number; every?: number }>();
  readonly notes: string[] = [];
  readonly badge = { text: '', icon: '' };
  rules: chrome.declarativeNetRequest.Rule[] = [];
  syncWrites = 0;
  hiddenPages = 0;
  /** Pages of Compaz (the screen, the settings) that are open: each holds its lock. */
  openPages = 0;
  /** Things that go wrong, by name. */
  readonly broken = new Set<'sync' | 'notifications' | 'toolbar' | 'tabs' | 'music'>();

  private readonly events = {
    message: event(), installed: event(), startup: event(), changed: event(), alarm: event(), note: event(), added: event(), removed: event(),
  };

  constructor(options: Options = {}) {
    this.sync = options.sync ?? new Map();
    this.access = new Set(options.access ?? ['tiktok.com', 'instagram.com', 'youtube.com', 'twitch.tv']);
    this.tabs = options.tabs ?? [];
    this.hidden = options.hiddenPage ?? false;
  }
  private readonly hidden: boolean;

  private fails(what: 'sync' | 'notifications' | 'toolbar' | 'tabs' | 'music'): void {
    if (this.broken.has(what)) throw new Error(`${what}: broken on purpose`);
  }

  private area(name: 'local' | 'sync') {
    const values = this[name];
    const check = () => name === 'sync' && this.fails('sync');
    const tell = (changes: Record<string, unknown>) => {
      if (Object.keys(changes).length) setImmediate(() => this.events.changed.fire(changes, name));
    };
    return {
      get: async (keys: string | string[] | null) => {
        check();
        const wanted = keys === null ? [...values.keys()] : [keys].flat();
        return structuredClone(Object.fromEntries(wanted.filter((k) => values.has(k)).map((k) => [k, values.get(k)])));
      },
      set: async (items: Record<string, unknown>) => {
        check();
        if (name === 'sync') this.syncWrites++;
        const changes: Record<string, unknown> = {};
        for (const [key, newValue] of Object.entries(structuredClone(items))) {
          if (JSON.stringify(values.get(key)) !== JSON.stringify(newValue)) changes[key] = { oldValue: values.get(key), newValue };
          values.set(key, newValue);
        }
        tell(changes);
      },
      remove: async (keys: string | string[]) => {
        check();
        for (const key of [keys].flat()) values.delete(key);
      },
    };
  }

  private chrome() {
    const { events } = this;
    const covers = (origin: string) => [...this.access].some((site) => origin.endsWith(`//${site}/*`) || origin.endsWith(`.${site}/*`));
    const matches = (url: string, pattern: string) => {
      const host = new URL(url).hostname;
      const site = pattern.replace(/^\*:\/\/(\*\.)?/, '').replace(/\/\*$/, '');
      return host === site || (pattern.startsWith('*://*.') && host.endsWith(`.${site}`));
    };
    return {
      i18n: { getUILanguage: () => 'es-CL' },
      runtime: {
        getURL: (path: string) => `chrome-extension://compaz/${path.replace(/^\//, '')}`,
        // As installed from the store: without the extra pieces of the development builds.
        getManifest: () => ({ version: '0.0.0', update_url: 'https://store.test' }),
        sendMessage: async () => this.fails('music'),
        getContexts: async () => Array.from({ length: this.hiddenPages }, () => ({})),
        onMessage: events.message, onInstalled: events.installed, onStartup: events.startup,
      },
      ...(this.hidden && {
        offscreen: {
          createDocument: async () => {
            this.fails('music');
            this.hiddenPages++;
          },
          closeDocument: async () => void this.hiddenPages--,
        },
      }),
      storage: { local: this.area('local'), sync: this.area('sync'), onChanged: events.changed },
      alarms: {
        create: async (name: string, { when, periodInMinutes }: { when?: number; periodInMinutes?: number }) => {
          const every = periodInMinutes && periodInMinutes * MINUTE;
          this.alarms.set(name, { when: when ?? Date.now() + every!, ...(every && { every }) });
        },
        clear: async (name: string) => this.alarms.delete(name),
        onAlarm: events.alarm,
      },
      declarativeNetRequest: {
        getDynamicRules: async () => structuredClone(this.rules),
        updateDynamicRules: async ({ removeRuleIds = [], addRules = [] }: { removeRuleIds?: number[]; addRules?: chrome.declarativeNetRequest.Rule[] }) => {
          this.rules = [...this.rules.filter((r) => !removeRuleIds.includes(r.id)), ...addRules];
        },
      },
      action: {
        setIcon: async ({ path }: { path: Record<string, string> }) => {
          this.fails('toolbar');
          this.badge.icon = path[16]!;
        },
        setBadgeText: async ({ text }: { text: string }) => void (this.badge.text = text),
        setBadgeBackgroundColor: async () => undefined,
        setTitle: async () => undefined,
      },
      tabs: {
        query: async ({ url }: { url: string[] }) => structuredClone(this.tabs.filter((t) => url.some((p) => matches(t.url, p)))),
        update: async (id: number, { url }: { url: string }) => {
          this.fails('tabs');
          this.tabs.find((t) => t.id === id)!.url = url;
        },
      },
      notifications: {
        create: async (_id: string, { message }: { message: string }) => {
          this.fails('notifications');
          this.notes.push(message);
        },
        onClicked: events.note,
      },
      permissions: {
        contains: async ({ origins }: { origins: string[] }) => origins.every(covers),
        onAdded: events.added, onRemoved: events.removed,
      },
    };
  }

  /** Opens it, with a background of its own. `installed`: the first time, or a new version. */
  async open(how: 'installed' | 'startup' = 'installed'): Promise<this> {
    Object.assign(globalThis, { chrome: this.chrome() });
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: { query: async () => ({ held: Array.from({ length: this.openPages }, () => ({ name: 'compaz:abierta', mode: 'shared' })), pending: [] }) } } });
    // Another address is another module: nothing is remembered from the one before.
    await import(`../src/background/service-worker.js?${++loads}`);
    this.events[how].fire({ reason: 'install' });
    await settle();
    return this;
  }

  /** Closes it: what was only in memory is gone, and alarms wait. */
  close(): void {
    for (const e of Object.values(this.events)) e.clear();
  }

  /** What a page sends; it gets the snapshot, as pages do. */
  send(payload: Command): Promise<Snapshot> {
    return new Promise((done) => void this.events.message.fire({ v: 1, payload }, {}, done));
  }
  save = (settings: Partial<Settings>) => this.send({ type: 'saveSettings', settings });

  /** Any message at all: whether the background said it would answer. */
  receives = (message: unknown): boolean => this.events.message.fire(message, {}, () => undefined).includes(true);

  /** Time goes by with the browser open: each alarm rings when it should. */
  async pass(minutes: number): Promise<void> {
    const end = Date.now() + minutes * MINUTE;
    for (;;) {
      const [name, alarm] = [...this.alarms].sort(([, a], [, b]) => a.when - b.when)[0] ?? [];
      if (!name || !alarm || alarm.when > end) break;
      mock.timers.setTime(Math.max(Date.now(), alarm.when));
      if (alarm.every) alarm.when += alarm.every;
      else this.alarms.delete(name);
      this.events.alarm.fire({ name, scheduledTime: Date.now() });
      await settle();
    }
    mock.timers.setTime(end);
  }

  async allow(site: string, given: boolean): Promise<void> {
    if (given) this.access.add(site);
    else this.access.delete(site);
    this.events[given ? 'added' : 'removed'].fire();
    await settle();
  }

  settle = settle;

  /** What is stored, without asking the background. */
  get data(): AppData {
    return this.local.get('compaz') as AppData;
  }
  get blocked(): string[] {
    return this.rules.map((r) => r.condition.requestDomains![0]!).sort();
  }
}
