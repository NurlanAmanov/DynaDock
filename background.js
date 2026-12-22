// ─── DynaDock — background service worker ────────────────────────────────────
// Keeps track of the tab that's playing media and relays it to all tabs.
// Forwards island commands (play/pause/next/prev) to the media tab.
// State is mirrored to chrome.storage.session so it survives worker sleep.

let mediaState = null; // { tabId, title, artist, artwork, playing, site, updatedAt }

// Restore after the worker wakes up (MV3 workers are killed when idle)
chrome.storage.session.get('di_media', (r) => {
    if (!mediaState && r && r.di_media) mediaState = r.di_media;
});

const sig = (s) => s ? [s.tabId, s.title, s.artist, s.artwork, s.playing, s.site].join('|') : 'null';
const fresh = (s) => s && Date.now() - (s.updatedAt || 0) < 15000 ? s : s; // keep even if stale; tab close clears it

function broadcast() {
    chrome.tabs.query({}, (tabs) => {
        for (const tab of tabs) {
            if (!tab.id) continue;
            chrome.tabs.sendMessage(tab.id, { type: 'di-media-state', state: mediaState }, () => {
                void chrome.runtime.lastError; // tabs without the content script
            });
        }
    });
}

function setState(next) {
    const changed = sig(next) !== sig(mediaState);
    mediaState = next ? { ...next, updatedAt: Date.now() } : null;
    chrome.storage.session.set({ di_media: mediaState });
    if (changed) broadcast();
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    switch (msg.type) {

        // A media-site tab reports its state (every ~2s)
        case 'di-media-update': {
            const tabId = sender.tab && sender.tab.id;
            if (!tabId) break;
            if (msg.state) {
                setState({ ...msg.state, tabId });
            } else if (mediaState && mediaState.tabId === tabId) {
                setState(null); // media stopped in that tab
            }
            break;
        }

        // An island asks for the current state
        case 'di-media-get': {
            if (mediaState) { sendResponse({ state: fresh(mediaState) }); return true; }
            chrome.storage.session.get('di_media', (r) => {
                mediaState = (r && r.di_media) || null;
                sendResponse({ state: mediaState });
            });
            return true;
        }

        // An island sends a command → forward to the media tab
        case 'di-media-command': {
            if (!mediaState) break;
            chrome.tabs.sendMessage(mediaState.tabId, { type: 'di-media-exec', cmd: msg.cmd }, () => {
                void chrome.runtime.lastError;
            });
            break;
        }

        // Jump to the media tab
        case 'di-media-focus': {
            if (!mediaState) break;
            chrome.tabs.update(mediaState.tabId, { active: true });
            chrome.tabs.get(mediaState.tabId, (tab) => {
                if (!chrome.runtime.lastError && tab.windowId !== undefined) {
                    chrome.windows.update(tab.windowId, { focused: true });
                }
            });
            break;
        }
    }
});

// Inject the content script into one tab (island.js guards against double-setup)
function injectInto(tabId, cb) {
    chrome.scripting.executeScript({ target: { tabId }, files: ['island.js'] })
        .then(() => cb && cb())
        .catch(() => {}); // chrome://, Web Store etc. — injection not allowed, fine
}

// On install/update/startup, attach to ALL already-open tabs
function injectAllTabs() {
    chrome.tabs.query({}, (tabs) => {
        for (const tab of tabs) {
            if (tab.id && /^https?:/.test(tab.url || '')) injectInto(tab.id);
        }
    });
}
chrome.runtime.onInstalled.addListener(injectAllTabs);
chrome.runtime.onStartup.addListener(injectAllTabs);

// Toolbar icon click → show/hide the island on the active tab
chrome.action.onClicked.addListener((tab) => {
    if (!tab.id) return;
    chrome.tabs.sendMessage(tab.id, { type: 'di-toggle' }, () => {
        const err = chrome.runtime.lastError;
        // Yalnız script HƏQİQƏTƏN yoxdursa inject edib yenidən göndər.
        // "port closed" (cavabsız qalma) xətasında ikinci toggle göndərmə!
        if (err && /Receiving end does not exist|Could not establish connection/i.test(err.message || '')) {
            injectInto(tab.id, () => {
                chrome.tabs.sendMessage(tab.id, { type: 'di-toggle' }, () => {
                    void chrome.runtime.lastError;
                });
            });
        }
    });
});

// Clear state when the media tab closes
chrome.tabs.onRemoved.addListener((tabId) => {
    if (mediaState && mediaState.tabId === tabId) setState(null);
});
