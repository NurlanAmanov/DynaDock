// ─── DynaDock — content script ───────────────────────────────────────────────
// Shows a pill at the top of every page. Expands on hover/click:
//   🎵 Music — YouTube / YouTube Music / Spotify / SoundCloud controls (even from another tab)
//   📋 Clips — copied text + images grabbed from clipboard (screenshots etc.)
//   📁 Files — files dropped onto the island
//   ⚙️ Settings — size, transparency, blur, accent color, background image

(() => {
    if (window.top !== window) return;
    // Eyni script iki dəfə işləməsin (content_scripts + executeScript)
    if (window.__dynadockLoaded) return;
    window.__dynadockLoaded = true;
    // Köhnə (orphan) adadan qalan DOM varsa təmizlə — reload-dan sonrakı yarış halı
    document.getElementById('di-host')?.remove();

    const MAX_CLIPS = 40;
    const MAX_FILES = 15;
    const MAX_FILE_BYTES = 3 * 1024 * 1024;

    const DEFAULTS = {
        scale: 100,      // %
        opacity: 52,     // %
        blur: 30,        // px
        accent: '#34d399',
        textColor: '#f2f2f4',
        font: 'system',
        bgImage: '',     // dataURL
    };

    const FONTS = {
        system: { label: 'System default', css: `-apple-system, 'Segoe UI', Roboto, sans-serif` },
        segoe: { label: 'Segoe UI', css: `'Segoe UI', sans-serif` },
        arial: { label: 'Arial', css: `Arial, Helvetica, sans-serif` },
        verdana: { label: 'Verdana', css: `Verdana, Geneva, sans-serif` },
        trebuchet: { label: 'Trebuchet MS', css: `'Trebuchet MS', sans-serif` },
        georgia: { label: 'Georgia (serif)', css: `Georgia, 'Times New Roman', serif` },
        mono: { label: 'Courier New (mono)', css: `'Courier New', Consolas, monospace` },
        comic: { label: 'Comic Sans MS', css: `'Comic Sans MS', cursive` },
    };

    // ─── CSS (inside shadow DOM, uses variables set from settings) ───────────
    const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: var(--font, -apple-system, 'Segoe UI', Roboto, sans-serif); }

    #island {
        position: fixed; top: 8px; left: 50%;
        transform: translateX(-50%) scale(var(--scale, 1));
        transform-origin: top center;
        z-index: 2147483647;
        background-color: rgba(16,16,22, var(--bg-a, .52));
        background-size: cover; background-position: center;
        backdrop-filter: blur(var(--blur, 30px)) saturate(1.8);
        -webkit-backdrop-filter: blur(var(--blur, 30px)) saturate(1.8);
        border: 1px solid rgba(255,255,255,.16);
        border-radius: 22px;
        color: var(--fg, #f2f2f4);
        box-shadow: 0 8px 32px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.1);
        width: 150px; height: 36px;
        overflow: hidden;
        transition: width .26s cubic-bezier(.3,1.2,.4,1), height .26s cubic-bezier(.3,1.2,.4,1), border-radius .25s;
        user-select: none;
        will-change: width, height;
        contain: layout paint;
    }
    #island.open { width: 390px; height: 320px; border-radius: 20px; }
    #island.drag { border-color: var(--accent, #34d399); }

    /* ── Collapsed pill ── */
    #pill { display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 14px; cursor: pointer; }
    #island.open #pill { display: none; }
    #pill .dot { width: 8px; height: 8px; border-radius: 50%; background: #666; flex: none; }
    #pill .dot.live { background: var(--accent, #34d399); animation: di-pulse 1.6s infinite; }
    @keyframes di-pulse { 50% { opacity: .35; } }
    #pill-title { flex: 1; font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: color-mix(in srgb, var(--fg,#f2f2f4) 94%, transparent); }
    #pill-badge { font-size: 10px; background: rgba(255,255,255,.14); border-radius: 10px; padding: 2px 7px; color: color-mix(in srgb, var(--fg,#f2f2f4) 80%, transparent); flex: none; }

    /* ── Expanded panel ── */
    #panel { display: none; flex-direction: column; height: 100%; }
    #island.open #panel { display: flex; }

    #tabs { display: flex; align-items: center; gap: 2px; padding: 8px 10px 6px; }
    .tab {
        flex: 1; text-align: center; font-size: 11.5px; padding: 6px 0; border-radius: 10px;
        color: color-mix(in srgb, var(--fg,#f2f2f4) 72%, transparent); cursor: pointer; background: transparent; border: none;
    }
    .tab.tab-ic { flex: 0 0 34px; font-size: 13px; }
    .tab:hover { background: rgba(255,255,255,.08); color: var(--fg,#f2f2f4); }
    .tab.on { background: rgba(255,255,255,.16); color: var(--fg,#f2f2f4); font-weight: 600; }
    #pin { width: 28px; height: 28px; border: none; background: transparent; color: color-mix(in srgb, var(--fg,#f2f2f4) 72%, transparent);
           border-radius: 8px; cursor: pointer; font-size: 13px; flex: none; }
    #pin:hover { background: rgba(255,255,255,.1); color: var(--fg,#f2f2f4); }
    #pin.on { color: var(--accent, #34d399); }
    #x-close { width: 28px; height: 28px; border: none; background: transparent;
               color: color-mix(in srgb, var(--fg,#f2f2f4) 72%, transparent);
               border-radius: 8px; cursor: pointer; font-size: 13px; flex: none; }
    #x-close:hover { background: rgba(255,80,80,.25); color: #fff; }

    .view { flex: 1; overflow-y: auto; padding: 4px 12px 12px; display: none; }
    .view.on { display: block; }
    .view::-webkit-scrollbar { width: 5px; }
    .view::-webkit-scrollbar-thumb { background: rgba(255,255,255,.2); border-radius: 3px; }

    .empty { text-align: center; color: color-mix(in srgb, var(--fg,#f2f2f4) 62%, transparent); font-size: 12px; padding: 40px 20px; line-height: 1.7; }

    /* ── Music ── */
    #m-box { display: flex; flex-direction: column; align-items: center; gap: 10px; padding-top: 10px; }
    #m-art { width: 96px; height: 96px; border-radius: 14px; object-fit: cover; background: rgba(255,255,255,.08);
             box-shadow: 0 6px 20px rgba(0,0,0,.45); }
    #m-title { font-size: 13.5px; font-weight: 600; text-align: center; max-width: 330px;
               white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    #m-artist { font-size: 11.5px; color: color-mix(in srgb, var(--fg,#f2f2f4) 72%, transparent); max-width: 330px;
                white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    #m-ctrl { display: flex; align-items: center; gap: 18px; margin-top: 2px; }
    #m-ctrl button {
        border: none; background: transparent; color: var(--fg,#f2f2f4); cursor: pointer;
        font-size: 18px; width: 40px; height: 40px; border-radius: 50%;
    }
    #m-ctrl button:hover { background: rgba(255,255,255,.14); }
    #m-play { font-size: 24px !important; background: rgba(255,255,255,.16) !important; }
    #m-site { font-size: 10px; color: color-mix(in srgb, var(--fg,#f2f2f4) 62%, transparent); cursor: pointer; }
    #m-site:hover { color: var(--accent, #34d399); text-decoration: underline; }

    /* ── List rows (clips + files) ── */
    .row {
        display: flex; align-items: center; gap: 10px;
        background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.06);
        border-radius: 12px;
        padding: 8px 10px; margin-bottom: 6px; cursor: pointer;
    }
    .row:hover { background: rgba(255,255,255,.13); }
    .row img.thumb { width: 44px; height: 44px; border-radius: 8px; object-fit: cover; flex: none; background: rgba(255,255,255,.08); }
    .row .ic { width: 32px; height: 32px; border-radius: 8px; flex: none; display: flex;
               align-items: center; justify-content: center; font-size: 15px; background: rgba(255,255,255,.09); }
    .row .body { flex: 1; min-width: 0; }
    .row .t1 { font-size: 11.5px; color: color-mix(in srgb, var(--fg,#f2f2f4) 96%, transparent); overflow: hidden; display: -webkit-box;
               -webkit-line-clamp: 2; -webkit-box-orient: vertical; word-break: break-word; }
    .row .t2 { font-size: 10px; color: color-mix(in srgb, var(--fg,#f2f2f4) 62%, transparent); margin-top: 2px; }
    .row .act { display: flex; gap: 2px; flex: none; }
    .row .act button {
        border: none; background: transparent; color: color-mix(in srgb, var(--fg,#f2f2f4) 68%, transparent); cursor: pointer;
        font-size: 12px; width: 24px; height: 24px; border-radius: 6px;
    }
    .row .act button:hover { background: rgba(255,255,255,.16); color: var(--fg,#f2f2f4); }

    .bar { display: flex; gap: 6px; margin: 2px 0 8px; }
    .bar button {
        flex: 1; border: none; border-radius: 10px; padding: 7px 0;
        background: rgba(255,255,255,.1); color: color-mix(in srgb, var(--fg,#f2f2f4) 94%, transparent); font-size: 11px; cursor: pointer;
    }
    .bar button:hover { background: rgba(255,255,255,.18); color: var(--fg,#f2f2f4); }

    #dropzone {
        border: 1.5px dashed rgba(255,255,255,.3); border-radius: 12px; text-align: center;
        color: color-mix(in srgb, var(--fg,#f2f2f4) 62%, transparent); font-size: 11.5px; padding: 14px 8px; margin-bottom: 8px;
    }
    #dropzone.over { border-color: var(--accent, #34d399); color: var(--accent, #34d399); background: rgba(255,255,255,.06); }

    /* ── Settings ── */
    .set-row { margin-bottom: 12px; }
    .set-row label { display: flex; justify-content: space-between; font-size: 11px; color: color-mix(in srgb, var(--fg,#f2f2f4) 80%, transparent); margin-bottom: 5px; }
    .set-row label b { color: var(--fg,#f2f2f4); font-weight: 600; }
    .set-row input[type=range] { width: 100%; accent-color: var(--accent, #34d399); }
    .set-row input[type=color] { width: 100%; height: 30px; border: none; background: transparent; cursor: pointer; }
    .set-row select {
        width: 100%; padding: 7px 8px; border-radius: 10px; font-size: 11.5px;
        background: rgba(30,30,38,.9); color: var(--fg,#f2f2f4);
        border: 1px solid rgba(255,255,255,.16); cursor: pointer; outline: none;
    }
    .set-row select option { background: #1e1e26; color: #f2f2f4; }
    .set-btns { display: flex; gap: 6px; }
    .set-btns button {
        flex: 1; border: none; border-radius: 10px; padding: 8px 0;
        background: rgba(255,255,255,.1); color: color-mix(in srgb, var(--fg,#f2f2f4) 94%, transparent); font-size: 11px; cursor: pointer;
    }
    .set-btns button:hover { background: rgba(255,255,255,.18); color: var(--fg,#f2f2f4); }

    #toast {
        position: absolute; bottom: 8px; left: 50%; transform: translateX(-50%);
        background: var(--accent, #34d399); color: #06281b; font-size: 11px; font-weight: 600;
        padding: 5px 14px; border-radius: 12px; opacity: 0; transition: opacity .25s; pointer-events: none;
        white-space: nowrap;
    }
    #toast.show { opacity: 1; }
    `;

    // ─── DOM setup ───────────────────────────────────────────────────────────
    const host = document.createElement('div');
    host.id = 'di-host';
    const shadow = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = CSS;
    shadow.appendChild(style);

    const island = document.createElement('div');
    island.id = 'island';
    island.innerHTML = `
        <div id="pill">
            <span class="dot" id="pill-dot"></span>
            <span id="pill-title">DynaDock</span>
            <span id="pill-badge">0</span>
        </div>
        <div id="panel">
            <div id="tabs">
                <button class="tab on" data-v="media">🎵 Music</button>
                <button class="tab" data-v="clips">📋 Clips</button>
                <button class="tab" data-v="files">📁 Files</button>
                <button class="tab tab-ic" data-v="set" title="Settings">⚙️</button>
                <button id="pin" title="Keep open">📌</button>
                <button id="x-close" title="Close">✕</button>
            </div>
            <div class="view on" id="v-media"></div>
            <div class="view" id="v-clips"></div>
            <div class="view" id="v-files"></div>
            <div class="view" id="v-set"></div>
            <div id="toast"></div>
        </div>
    `;
    shadow.appendChild(island);
    (document.body || document.documentElement).appendChild(host);

    // ─── Orphan guard ────────────────────────────────────────────────────────
    // When the extension is reloaded/updated, old content scripts stay on the
    // page but lose their chrome.* context ("Extension context invalidated").
    // Every chrome call goes through these guards; once dead, timers stop and
    // the old island removes itself (the fresh script takes over on reload).
    let dead = false;
    const timers = [];
    function die() {
        if (dead) return;
        dead = true;
        timers.forEach(clearInterval);
        host.remove();
    }
    function alive() {
        try { if (chrome.runtime && chrome.runtime.id) return true; } catch { /* invalidated */ }
        die();
        return false;
    }
    function sendBg(msg, cb) {
        if (!alive()) return;
        try {
            chrome.runtime.sendMessage(msg, (r) => {
                const err = chrome.runtime.lastError; // always touch it
                if (cb && !err) cb(r);
            });
        } catch { die(); }
    }

    const $ = (sel) => island.querySelector(sel);
    const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

    let toastTimer;
    function toast(msg) {
        const t = $('#toast');
        t.textContent = msg;
        t.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => t.classList.remove('show'), 1600);
    }

    // ─── Open / close ─────────────────────────────────────────────────────────
    let pinned = false;
    let closeTimer;

    // Lazy render: lists are rebuilt only when the panel is open (or opening)
    const dirty = { clips: true, files: true };
    function renderDirty() {
        if (dirty.clips) { dirty.clips = false; renderClips(); }
        if (dirty.files) { dirty.files = false; renderFiles(); }
    }

    function open() {
        clearTimeout(closeTimer);
        island.classList.add('open');
        renderDirty();
    }
    function close() {
        if (pinned) return;
        closeTimer = setTimeout(() => island.classList.remove('open'), 350);
    }

    island.addEventListener('mouseenter', open);
    island.addEventListener('mouseleave', close);
    $('#pill').addEventListener('click', () => {
        island.classList.contains('open') ? island.classList.remove('open') : open();
    });
    $('#pin').addEventListener('click', () => {
        pinned = !pinned;
        $('#pin').classList.toggle('on', pinned);
        toast(pinned ? 'Pinned' : 'Unpinned');
    });
    // ✕ — paneli dərhal bağla (pin olsa belə)
    $('#x-close').addEventListener('click', () => {
        pinned = false;
        $('#pin').classList.remove('on');
        island.classList.remove('open');
    });

    island.querySelectorAll('.tab').forEach((b) => {
        b.addEventListener('click', () => {
            island.querySelectorAll('.tab').forEach((x) => x.classList.toggle('on', x === b));
            island.querySelectorAll('.view').forEach((v) =>
                v.classList.toggle('on', v.id === 'v-' + b.dataset.v));
        });
    });

    // ─── Storage helpers ──────────────────────────────────────────────────────
    const store = {
        get: (key, def) => new Promise((res) => {
            if (!alive()) return res(def);
            try { chrome.storage.local.get({ [key]: def }, (r) => res(r[key])); }
            catch { die(); res(def); }
        }),
        set: (key, val) => new Promise((res) => {
            if (!alive()) return res();
            try { chrome.storage.local.set({ [key]: val }, res); }
            catch { die(); res(); }
        }),
    };
    const fmtTime = (ts) => new Date(ts).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' });
    const fmtSize = (b) => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB'
        : b > 1024 ? Math.round(b / 1024) + ' KB' : b + ' B';

    function shrinkImage(blob, maxSide = 900, type = 'image/png', quality) {
        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(blob);
            const img = new Image();
            img.onload = () => {
                const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
                const c = document.createElement('canvas');
                c.width = Math.round(img.width * scale);
                c.height = Math.round(img.height * scale);
                c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                URL.revokeObjectURL(url);
                resolve(c.toDataURL(type, quality));
            };
            img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('img')); };
            img.src = url;
        });
    }
    // kiçik önizləmə — siyahılarda böyük şəkli deşifrə etməmək üçün
    const makeThumb = (blob) => shrinkImage(blob, 140, 'image/jpeg', 0.75);
    const dataUrlToBlob = async (dataUrl) => await (await fetch(dataUrl)).blob();

    // ─── ⚙️ SETTINGS ─────────────────────────────────────────────────────────
    let settings = { ...DEFAULTS };

    function applySettings() {
        island.style.setProperty('--scale', settings.scale / 100);
        island.style.setProperty('--bg-a', settings.opacity / 100);
        island.style.setProperty('--blur', settings.blur + 'px');
        island.style.setProperty('--accent', settings.accent);
        island.style.setProperty('--fg', settings.textColor);
        island.style.setProperty('--font', (FONTS[settings.font] || FONTS.system).css);
        if (settings.bgImage) {
            const a = Math.min(0.9, settings.opacity / 100 + 0.15);
            island.style.backgroundImage =
                `linear-gradient(rgba(12,12,16,${a}), rgba(12,12,16,${a})), url(${settings.bgImage})`;
        } else {
            island.style.backgroundImage = '';
        }
    }

    async function saveSettings() {
        await store.set('di_settings', settings);
    }

    function renderSettings() {
        const v = $('#v-set');
        v.innerHTML = `
            <div class="set-row">
                <label>Size <b>${settings.scale}%</b></label>
                <input type="range" id="s-scale" min="70" max="150" step="5" value="${settings.scale}">
            </div>
            <div class="set-row">
                <label>Background opacity <b>${settings.opacity}%</b></label>
                <input type="range" id="s-op" min="10" max="95" step="5" value="${settings.opacity}">
            </div>
            <div class="set-row">
                <label>Blur <b>${settings.blur}px</b></label>
                <input type="range" id="s-blur" min="0" max="40" step="2" value="${settings.blur}">
            </div>
            <div class="set-row" style="display:flex;gap:8px">
                <div style="flex:1">
                    <label>Accent color</label>
                    <input type="color" id="s-accent" value="${settings.accent}">
                </div>
                <div style="flex:1">
                    <label>Text color</label>
                    <input type="color" id="s-fg" value="${settings.textColor}">
                </div>
            </div>
            <div class="set-row">
                <label>Font</label>
                <select id="s-font">
                    ${Object.entries(FONTS).map(([k, f]) =>
                        `<option value="${k}" ${k === settings.font ? 'selected' : ''}>${f.label}</option>`).join('')}
                </select>
            </div>
            <div class="set-btns" style="margin-bottom:10px">
                <button id="s-img">🖼 Background image…</button>
                <button id="s-img-x" ${settings.bgImage ? '' : 'disabled style="opacity:.4"'}>✕ Remove</button>
            </div>
            <div class="set-btns">
                <button id="s-reset">↺ Reset to defaults</button>
            </div>
            <input type="file" id="s-file" accept="image/*" style="display:none">`;

        const live = (id, key, suffix) => {
            v.querySelector(id).addEventListener('input', (e) => {
                settings[key] = +e.target.value;
                applySettings();
                e.target.closest('.set-row').querySelector('b').textContent = e.target.value + suffix;
            });
            v.querySelector(id).addEventListener('change', saveSettings);
        };
        live('#s-scale', 'scale', '%');
        live('#s-op', 'opacity', '%');
        live('#s-blur', 'blur', 'px');

        v.querySelector('#s-accent').addEventListener('input', (e) => {
            settings.accent = e.target.value;
            applySettings();
        });
        v.querySelector('#s-accent').addEventListener('change', saveSettings);

        v.querySelector('#s-fg').addEventListener('input', (e) => {
            settings.textColor = e.target.value;
            applySettings();
        });
        v.querySelector('#s-fg').addEventListener('change', saveSettings);

        v.querySelector('#s-font').addEventListener('change', (e) => {
            settings.font = e.target.value;
            applySettings();
            saveSettings();
        });

        v.querySelector('#s-img').addEventListener('click', () => v.querySelector('#s-file').click());
        v.querySelector('#s-file').addEventListener('change', async (e) => {
            const f = e.target.files[0];
            if (!f) return;
            settings.bgImage = await shrinkImage(f, 700);
            applySettings();
            await saveSettings();
            renderSettings();
            toast('Background set');
        });
        v.querySelector('#s-img-x').addEventListener('click', async () => {
            settings.bgImage = '';
            applySettings();
            await saveSettings();
            renderSettings();
        });
        v.querySelector('#s-reset').addEventListener('click', async () => {
            settings = { ...DEFAULTS };
            applySettings();
            await saveSettings();
            renderSettings();
            toast('Defaults restored');
        });
    }

    store.get('di_settings', DEFAULTS).then((s) => {
        settings = { ...DEFAULTS, ...s };
        applySettings();
        renderSettings();
    });

    // ─── 📋 CLIPS ────────────────────────────────────────────────────────────
    async function addClip(item) {
        const clips = await store.get('di_clips', []);
        if (item.kind === 'text' && clips[0] && clips[0].kind === 'text' && clips[0].text === item.text) return;
        clips.unshift({ id: Date.now() + '' + Math.random().toString(36).slice(2, 6), time: Date.now(), ...item });
        await store.set('di_clips', clips.slice(0, MAX_CLIPS));
    }

    document.addEventListener('copy', () => {
        const text = String(window.getSelection() || '').trim();
        if (text) addClip({ kind: 'text', text, source: location.hostname });
    }, true);
    document.addEventListener('cut', () => {
        const text = String(window.getSelection() || '').trim();
        if (text) addClip({ kind: 'text', text, source: location.hostname });
    }, true);

    async function importClipboard() {
        try {
            const items = await navigator.clipboard.read();
            let added = 0;
            for (const it of items) {
                const imgType = it.types.find((t) => t.startsWith('image/'));
                if (imgType) {
                    const blob = await it.getType(imgType);
                    const dataUrl = await shrinkImage(blob);
                    const thumb = await makeThumb(blob);
                    await addClip({ kind: 'image', dataUrl, thumb, source: 'clipboard' });
                    added++;
                } else if (it.types.includes('text/plain')) {
                    const text = (await (await it.getType('text/plain')).text()).trim();
                    if (text) { await addClip({ kind: 'text', text, source: 'clipboard' }); added++; }
                }
            }
            toast(added ? 'Added from clipboard' : 'Clipboard is empty');
        } catch {
            try {
                const text = (await navigator.clipboard.readText()).trim();
                if (text) { await addClip({ kind: 'text', text, source: 'clipboard' }); toast('Text added'); return; }
            } catch { /* empty */ }
            toast('Could not read clipboard');
        }
    }

    async function renderClips() {
        const clips = await store.get('di_clips', []);
        $('#pill-badge').textContent = clips.length;
        const v = $('#v-clips');
        v.innerHTML = `
            <div class="bar">
                <button id="c-import">📥 Grab from clipboard (image/text)</button>
                <button id="c-clear" style="flex:0 0 64px">🗑 Clear</button>
            </div>`;

        if (!clips.length) {
            v.insertAdjacentHTML('beforeend',
                `<div class="empty">Nothing here yet.<br>Copy any text on a page — it lands here automatically.<br>For screenshots/images press «Grab from clipboard».</div>`);
        }

        for (const c of clips) {
            const row = document.createElement('div');
            row.className = 'row';
            if (c.kind === 'image') {
                row.innerHTML = `
                    <img class="thumb" loading="lazy" src="${c.thumb || c.dataUrl}">
                    <div class="body"><div class="t1">Image</div>
                        <div class="t2">${esc(c.source)} · ${fmtTime(c.time)}</div></div>
                    <div class="act">
                        <button data-a="dl" title="Download">⬇️</button>
                        <button data-a="del" title="Delete">✕</button>
                    </div>`;
            } else {
                row.innerHTML = `
                    <div class="ic">📝</div>
                    <div class="body"><div class="t1">${esc(c.text.slice(0, 160))}</div>
                        <div class="t2">${esc(c.source)} · ${fmtTime(c.time)}</div></div>
                    <div class="act"><button data-a="del" title="Delete">✕</button></div>`;
            }

            row.addEventListener('click', async (e) => {
                const a = e.target.closest('button')?.dataset.a;
                if (a === 'del') {
                    await store.set('di_clips', (await store.get('di_clips', [])).filter((x) => x.id !== c.id));
                    return;
                }
                if (a === 'dl') {
                    const link = document.createElement('a');
                    link.href = c.dataUrl;
                    link.download = 'island-image-' + c.id + '.png';
                    link.click();
                    return;
                }
                try {
                    if (c.kind === 'image') {
                        const blob = await dataUrlToBlob(c.dataUrl);
                        await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
                    } else {
                        await navigator.clipboard.writeText(c.text);
                    }
                    toast('Copied ✓');
                } catch { toast('Copy failed'); }
            });
            v.appendChild(row);
        }

        v.querySelector('#c-import').addEventListener('click', importClipboard);
        v.querySelector('#c-clear').addEventListener('click', () => store.set('di_clips', []));
    }

    // ─── 📁 FILES ────────────────────────────────────────────────────────────
    async function addFiles(fileList) {
        const files = await store.get('di_files', []);
        let added = 0, skipped = 0;
        for (const f of fileList) {
            if (f.size > MAX_FILE_BYTES) { skipped++; continue; }
            const dataUrl = await new Promise((res) => {
                const r = new FileReader();
                r.onload = () => res(r.result);
                r.readAsDataURL(f);
            });
            const isImage = (f.type || '').startsWith('image/');
            files.unshift({
                id: Date.now() + '' + Math.random().toString(36).slice(2, 6),
                name: f.name, size: f.size, mime: f.type || 'file',
                isImage,
                thumb: isImage ? await makeThumb(f).catch(() => '') : '',
                dataUrl, time: Date.now(),
            });
            added++;
        }
        await store.set('di_files', files.slice(0, MAX_FILES));
        toast(skipped ? `${added} added, ${skipped} too big (>3MB)` : `${added} file(s) added`);
    }

    async function renderFiles() {
        const files = await store.get('di_files', []);
        const v = $('#v-files');
        v.innerHTML = `
            <div id="dropzone">⬇️ Drop files here (max 3MB)</div>
            <div class="bar"><button id="f-clear">🗑 Clear all</button></div>`;

        if (!files.length) {
            v.insertAdjacentHTML('beforeend', `<div class="empty">No files yet.<br>Drag a file from your computer onto the island.</div>`);
        }

        for (const f of files) {
            const row = document.createElement('div');
            row.className = 'row';
            const icon = f.isImage ? `<img class="thumb" loading="lazy" src="${f.thumb || f.dataUrl}">`
                : `<div class="ic">${f.mime.includes('pdf') ? '📄' : f.mime.includes('zip') ? '🗜️' : f.mime.startsWith('audio') ? '🎧' : f.mime.startsWith('video') ? '🎬' : '📁'}</div>`;
            row.innerHTML = `
                ${icon}
                <div class="body"><div class="t1">${esc(f.name)}</div>
                    <div class="t2">${fmtSize(f.size)} · ${fmtTime(f.time)}</div></div>
                <div class="act">
                    <button data-a="dl" title="Download">⬇️</button>
                    <button data-a="del" title="Delete">✕</button>
                </div>`;
            row.addEventListener('click', async (e) => {
                const a = e.target.closest('button')?.dataset.a;
                if (a === 'del') {
                    await store.set('di_files', (await store.get('di_files', [])).filter((x) => x.id !== f.id));
                    return;
                }
                if (a === 'dl' || !f.isImage) {
                    const link = document.createElement('a');
                    link.href = f.dataUrl;
                    link.download = f.name;
                    link.click();
                    return;
                }
                try {
                    const blob = await dataUrlToBlob(f.dataUrl);
                    await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
                    toast('Image copied to clipboard ✓');
                } catch { toast('Copy failed'); }
            });
            v.appendChild(row);
        }
        v.querySelector('#f-clear').addEventListener('click', () => store.set('di_files', []));
    }

    // Drag & drop — island opens itself when a file is dragged over it
    ['dragenter', 'dragover'].forEach((ev) =>
        island.addEventListener(ev, (e) => {
            e.preventDefault(); e.stopPropagation();
            island.classList.add('drag');
            open();
            island.querySelector('.tab[data-v="files"]').click();
            const dz = $('#dropzone'); if (dz) dz.classList.add('over');
        }));
    ['dragleave', 'drop'].forEach((ev) =>
        island.addEventListener(ev, (e) => {
            e.preventDefault(); e.stopPropagation();
            island.classList.remove('drag');
            const dz = $('#dropzone'); if (dz) dz.classList.remove('over');
            if (ev === 'drop' && e.dataTransfer?.files?.length) addFiles([...e.dataTransfer.files]);
        }));

    // ─── 🎵 MUSIC (display side) ─────────────────────────────────────────────
    let media = null;

    let lastMediaSig;
    function renderMedia() {
        const sigNow = JSON.stringify(media);
        if (sigNow === lastMediaSig) return; // dəyişiklik yoxdursa DOM-a toxunma
        lastMediaSig = sigNow;
        const v = $('#v-media');
        const dot = $('#pill-dot');
        const pillTitle = $('#pill-title');

        if (!media) {
            dot.classList.remove('live');
            pillTitle.textContent = 'DynaDock';
            v.innerHTML = `<div class="empty">Nothing playing.<br>Open YouTube, YouTube Music or Spotify —<br>the track will show up here. 🎶</div>`;
            return;
        }

        dot.classList.toggle('live', media.playing);
        pillTitle.textContent = (media.playing ? '♪ ' : '⏸ ') + media.title;

        v.innerHTML = `
            <div id="m-box">
                <img id="m-art" src="${media.artwork || ''}" ${media.artwork ? '' : 'style="display:none"'}>
                <div id="m-title">${esc(media.title)}</div>
                <div id="m-artist">${esc(media.artist || '')}</div>
                <div id="m-ctrl">
                    <button id="m-prev" title="Previous">⏮</button>
                    <button id="m-play" title="Play / Pause">${media.playing ? '⏸' : '▶️'}</button>
                    <button id="m-next" title="Next">⏭</button>
                </div>
                <div id="m-site">↗ Go to ${esc(media.site)} tab</div>
            </div>`;

        const cmd = (c) => sendBg({ type: 'di-media-command', cmd: c });
        v.querySelector('#m-prev').addEventListener('click', () => cmd('prev'));
        v.querySelector('#m-play').addEventListener('click', () => cmd('playpause'));
        v.querySelector('#m-next').addEventListener('click', () => cmd('next'));
        v.querySelector('#m-site').addEventListener('click', () =>
            sendBg({ type: 'di-media-focus' }));
    }

    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
        if (msg.type === 'di-media-state') { media = msg.state; renderMedia(); }
        if (msg.type === 'di-media-exec') execMediaCommand(msg.cmd);
        if (msg.type === 'di-toggle') {
            sendResponse({ ok: true }); // background bilsin ki, script buradadır
            // 2 vəziyyət: 1-ci klik → görün + açıl, 2-ci klik → bağlan + tam gizlən
            // Vəziyyət yadda saxlanır: F5-dən və bütün tablarda qüvvədədir
            if (host.style.display === 'none' || !island.classList.contains('open')) {
                host.style.display = '';
                open();
                store.set('di_hidden', false);
            } else {
                clearTimeout(closeTimer);
                island.classList.remove('open');
                host.style.display = 'none';
                store.set('di_hidden', true);
            }
        }
    });

    function pullMediaState() {
        sendBg({ type: 'di-media-get' }, (r) => {
            if (r) { media = r.state; renderMedia(); }
        });
    }
    pullMediaState();
    // re-sync periodically in case the background worker was asleep
    timers.push(setInterval(pullMediaState, 5000));

    // Storage changes: mark lists dirty; rebuild (debounced) only if panel is open
    let listRenderTimer;
    chrome.storage.onChanged.addListener((ch) => {
        if (ch.di_clips) {
            dirty.clips = true;
            $('#pill-badge').textContent = (ch.di_clips.newValue || []).length;
        }
        if (ch.di_files) dirty.files = true;
        if ((ch.di_clips || ch.di_files) && island.classList.contains('open')) {
            clearTimeout(listRenderTimer);
            listRenderTimer = setTimeout(renderDirty, 150);
        }
        if (ch.di_hidden) {
            const hid = !!ch.di_hidden.newValue;
            host.style.display = hid ? 'none' : '';
            if (hid) { clearTimeout(closeTimer); island.classList.remove('open'); }
        }
        if (ch.di_settings) {
            const incoming = { ...DEFAULTS, ...ch.di_settings.newValue };
            // öz tabımızın yazdığı dəyişikliyin əks-sədasına re-render etmə
            if (JSON.stringify(incoming) !== JSON.stringify(settings)) {
                settings = incoming;
                applySettings();
                renderSettings();
            }
        }
    });

    renderMedia();
    store.get('di_clips', []).then((c) => { $('#pill-badge').textContent = c.length; });
    // gizli vəziyyət yadda qalıb? (F5 / yeni tab)
    store.get('di_hidden', false).then((hid) => { if (hid) host.style.display = 'none'; });

    // ─── 🎵 MUSIC (detector side — runs on media sites) ──────────────────────
    const h = location.hostname;
    const SITE =
        h.includes('music.youtube.com') ? 'ytmusic' :
        h.includes('youtube.com') ? 'youtube' :
        h.includes('open.spotify.com') ? 'spotify' :
        h.includes('soundcloud.com') ? 'soundcloud' : null;

    function q(sel) { return document.querySelector(sel); }
    function mediaEl() {
        return [...document.querySelectorAll('video,audio')]
            .find((m) => m.duration > 0 && !m.ended) || q('video') || q('audio');
    }

    function readState() {
        const el = mediaEl();
        switch (SITE) {
            case 'youtube': {
                if (!el || !el.duration) return null;
                const onWatch = location.pathname.startsWith('/watch');
                // watch səhifəsində həmişə göstər; başqa səhifədə (miniplayer) yalnız çalırsa
                if (!onWatch && el.paused) return null;
                const vid = new URLSearchParams(location.search).get('v');
                return {
                    site: 'YouTube',
                    title: (q('#title h1 yt-formatted-string')?.textContent
                        || q('.miniplayer #video-title')?.textContent
                        || document.title.replace(/ - YouTube$/, '')).trim(),
                    artist: q('#owner #channel-name a')?.textContent.trim() || '',
                    artwork: vid ? `https://i.ytimg.com/vi/${vid}/mqdefault.jpg` : '',
                    playing: !el.paused,
                };
            }
            case 'ytmusic': {
                const title = q('.title.ytmusic-player-bar')?.textContent.trim();
                if (!title) return null;
                return {
                    site: 'YouTube Music',
                    title,
                    artist: q('.byline.ytmusic-player-bar')?.textContent.split('•')[0].trim() || '',
                    artwork: q('.image.ytmusic-player-bar')?.src || '',
                    playing: el ? !el.paused : false,
                };
            }
            case 'spotify': {
                const title = q('[data-testid="context-item-link"]')?.textContent.trim()
                    || q('[data-testid="context-item-info-title"]')?.textContent.trim();
                if (!title) return null;
                const playBtn = q('[data-testid="control-button-playpause"]');
                return {
                    site: 'Spotify',
                    title,
                    artist: q('[data-testid="context-item-info-artist"]')?.textContent.trim() || '',
                    artwork: q('[data-testid="cover-art-image"]')?.src
                        || q('[data-testid="now-playing-widget"] img')?.src || '',
                    playing: playBtn ? playBtn.getAttribute('aria-label')?.toLowerCase().includes('pause') : false,
                };
            }
            case 'soundcloud': {
                const title = q('.playbackSoundBadge__titleLink span[aria-hidden]')?.textContent.trim();
                if (!title) return null;
                return {
                    site: 'SoundCloud',
                    title,
                    artist: q('.playbackSoundBadge__lightLink')?.textContent.trim() || '',
                    artwork: (q('.playbackSoundBadge__avatar .image__full')?.style.backgroundImage || '')
                        .replace(/^url\("?|"?\)$/g, ''),
                    playing: q('.playControl')?.classList.contains('playing') || false,
                };
            }
            default: {
                if (!el || el.paused) return null;
                return { site: h, title: document.title, artist: '', artwork: '', playing: true };
            }
        }
    }

    function execMediaCommand(c) {
        const el = mediaEl();
        switch (SITE) {
            case 'youtube':
                if (c === 'playpause') el && (el.paused ? el.play() : el.pause());
                if (c === 'next') q('.ytp-next-button')?.click();
                if (c === 'prev') { if (el) el.currentTime = 0; }
                break;
            case 'ytmusic':
                if (c === 'playpause') q('#play-pause-button')?.click();
                if (c === 'next') q('.next-button')?.click();
                if (c === 'prev') q('.previous-button')?.click();
                break;
            case 'spotify':
                if (c === 'playpause') q('[data-testid="control-button-playpause"]')?.click();
                if (c === 'next') q('[data-testid="control-button-skip-forward"]')?.click();
                if (c === 'prev') q('[data-testid="control-button-skip-back"]')?.click();
                break;
            case 'soundcloud':
                if (c === 'playpause') q('.playControl')?.click();
                if (c === 'next') q('.skipControl__next')?.click();
                if (c === 'prev') q('.skipControl__previous')?.click();
                break;
            default:
                if (c === 'playpause') el && (el.paused ? el.play() : el.pause());
                if (c === 'prev' && el) el.currentTime = 0;
        }
        setTimeout(reportState, 300);
    }

    // Report every 2s (no change-skip: keeps the background worker's state fresh
    // even after Chrome puts the worker to sleep and wipes its memory).
    let everPlayed = false;
    function reportState() {
        const state = readState();
        if (state) everPlayed = true;
        if (!SITE && !state && !everPlayed) return; // non-media pages stay silent
        sendBg({ type: 'di-media-update', state });
    }

    timers.push(setInterval(reportState, 2000));
})();
