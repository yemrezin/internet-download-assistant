/**
 * Chrome API Mock for Node.js Automated Testing
 */
export function setupChromeMock() {
  const sessionStore = new Map();
  const localStore = new Map();
  const dynamicRules = [];

  const chromeMock = {
    storage: {
      session: {
        async get(keys) {
          if (typeof keys === 'string') {
            return { [keys]: sessionStore.get(keys) };
          }
          if (Array.isArray(keys)) {
            const res = {};
            keys.forEach((k) => (res[k] = sessionStore.get(k)));
            return res;
          }
          const res = {};
          sessionStore.forEach((v, k) => (res[k] = v));
          return res;
        },
        async set(obj) {
          for (const [k, v] of Object.entries(obj)) {
            sessionStore.set(k, v);
          }
        },
        async remove(keys) {
          const list = Array.isArray(keys) ? keys : [keys];
          list.forEach((k) => sessionStore.delete(k));
        }
      },
      local: {
        async get(defaults) {
          const res = { ...defaults };
          localStore.forEach((v, k) => (res[k] = v));
          return res;
        },
        async set(obj) {
          for (const [k, v] of Object.entries(obj)) {
            localStore.set(k, v);
          }
        }
      }
    },
    declarativeNetRequest: {
      async getDynamicRules() {
        return [...dynamicRules];
      },
      async updateDynamicRules({ removeRuleIds = [], addRules = [] }) {
        for (const id of removeRuleIds) {
          const idx = dynamicRules.findIndex((r) => r.id === id);
          if (idx >= 0) dynamicRules.splice(idx, 1);
        }
        for (const rule of addRules) {
          dynamicRules.push(rule);
        }
      }
    },
    action: {
      badgeText: '',
      badgeBgColor: '',
      async setBadgeText({ text, tabId }) {
        chromeMock.action.badgeText = text;
      },
      async setBadgeBackgroundColor({ color, tabId }) {
        chromeMock.action.badgeBgColor = color;
      }
    },
    tabs: {
      tabsMap: new Map(),
      async get(tabId) {
        if (!chromeMock.tabs.tabsMap.has(tabId)) {
          throw new Error('Tab not found');
        }
        return chromeMock.tabs.tabsMap.get(tabId);
      },
      async query(queryInfo) {
        return Array.from(chromeMock.tabs.tabsMap.values()).filter((t) => {
          if (queryInfo.active && !t.active) return false;
          return true;
        });
      },
      onUpdated: { addListener: () => {} },
      onRemoved: { addListener: () => {} },
      onActivated: { addListener: () => {} }
    },
    downloads: {
      downloadsHistory: [],
      download(options, callback) {
        chromeMock.downloads.downloadsHistory.push(options);
        const id = Math.floor(Math.random() * 10000) + 1;
        if (callback) callback(id);
      }
    },
    runtime: {
      lastError: null,
      onMessage: { addListener: () => {} },
      sendMessage: async (msg) => ({ success: true })
    }
  };

  globalThis.chrome = chromeMock;
  return chromeMock;
}
