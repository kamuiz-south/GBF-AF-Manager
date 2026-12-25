/**
 * popup.js
 * ポップアップUIのロジック。background.js と通信して
 * 収集状態を表示・操作する。
 */

// Apply translations to data-i18n elements
document.querySelectorAll('[data-i18n]').forEach(el => {
    const minput = chrome.i18n.getMessage(el.getAttribute('data-i18n'));
    if (minput) el.innerHTML = minput;
});
document.querySelectorAll('[data-i18n-title]').forEach(el => {
    const minput = chrome.i18n.getMessage(el.getAttribute('data-i18n-title'));
    if (minput) el.title = minput;
});

const dot = document.getElementById('dot');
const statusText = document.getElementById('statusText');
const progressWrap = document.getElementById('progressWrap');
const progressBar = document.getElementById('progressBar');
const pagesLabel = document.getElementById('pagesLabel');
const pagesMissing = document.getElementById('pagesMissing');
const completeBanner = document.getElementById('completeBanner');
const btnStart = document.getElementById('btnStart');
const btnStop = document.getElementById('btnStop');
const btnDl = document.getElementById('btnDl');
const btnSend = document.getElementById('btnSend');
const btnReset = document.getElementById('btnReset');
const pageNav = document.getElementById('pageNav');
const btnFirst = document.getElementById('btnFirst');
const btnPrev = document.getElementById('btnPrev');
const btnNext = document.getElementById('btnNext');
const btnLast = document.getElementById('btnLast');
const pageNavCurrent = document.getElementById('pageNavCurrent');
const chkAutoDl = document.getElementById('chkAutoDl');
const autoDlRow = document.getElementById('autoDlRow');
const sendStatus = document.getElementById('sendStatus');

// ---------- AFページ操作 ----------
const GBF_PAGE_URL_PREFIX = 'https://game.granbluefantasy.jp/#list/0/';
const GBF_PAGE_URL_SUFFIX = '/0/4';
const GBF_PAGE_URL_RE = /^https:\/\/game\.granbluefantasy\.jp\/#list\/0\/(\d+)\/0\/4/;

let currentPage = null;        // ゲーム側で現在開いているAFリストのページ
let lastPage = null;           // ゲーム側 store.last から取得した最終ページ
let collectionLastPage = null; // 収集データ（data.last）から取得した最終ページ
let gbfTabId = null;           // 操作対象のGBFタブ

// ページ移動はゲームの読み込みを待ちながら1ページずつ順番に実行する
const navQueue = [];
let navRunning = false;
let navWaiter = null;
let lastLoadedPage = null;     // 直近に読み込みが完了したAFページ

function buildGbfPageUrl(page) {
    return `${GBF_PAGE_URL_PREFIX}${page}${GBF_PAGE_URL_SUFFIX}`;
}

function parseGbfPage(url) {
    const match = String(url || '').match(GBF_PAGE_URL_RE);
    return match ? parseInt(match[1], 10) : null;
}

// ゲーム側の最終ページを優先し、無ければ収集データの total を使う
function getLastPage() {
    if (Number.isInteger(lastPage) && lastPage > 0) return lastPage;
    if (Number.isInteger(collectionLastPage) && collectionLastPage > 0) return collectionLastPage;
    return null;
}

function updatePageNav() {
    const last = getLastPage();
    const hasPage = Number.isInteger(currentPage) && currentPage > 0;
    const hasLast = Number.isInteger(last) && last > 0;

    // 1ページ目では「←」、最終ページでは「→」を無効化する。
    // 「1」「Last」は同じページをもう一度開く用途にも使えるよう常に有効にする。
    btnFirst.disabled = false;
    btnPrev.disabled = !hasPage || currentPage <= 1;
    btnNext.disabled = !hasPage || (hasLast && currentPage >= last);
    btnLast.disabled = !hasLast;

    pageNavCurrent.textContent = hasPage
        ? (hasLast ? `${currentPage} / ${last}` : `${currentPage}`)
        : '';
}

// ページ移動中か（連打キューを含む）
function isNavigating() {
    return navRunning || navQueue.length > 0;
}

function applyPageState(state) {
    if (!state) return;
    const page = Number(state.page);
    const last = Number(state.last);
    if (!isNavigating()) {
        currentPage = Number.isInteger(page) && page > 0 ? page : null;
    }
    if (Number.isInteger(last) && last > 0) lastPage = last;
    updatePageNav();
    if (Number.isInteger(page) && page > 0) {
        lastLoadedPage = page;
        resolveNavWaiter(page);
    }
}

// ページ移動後、そのページの一覧が実際に読み込まれるまで待つ
function resolveNavWaiter(page) {
    if (!navWaiter || navWaiter.page !== page) return;
    const waiter = navWaiter;
    navWaiter = null;
    clearTimeout(waiter.timer);
    waiter.resolve();
}

function waitForLoadedPage(page, timeoutMs) {
    return new Promise((resolve) => {
        const timer = setTimeout(() => {
            if (navWaiter && navWaiter.timer === timer) navWaiter = null;
            resolve();
        }, timeoutMs);
        navWaiter = { page, timer, resolve };
    });
}

async function findGbfTab() {
    const tabs = await chrome.tabs.query({ url: 'https://game.granbluefantasy.jp/*' });
    if (!tabs.length) return null;
    return tabs.find(tab => tab.active) || tabs[0];
}

// コンテンツスクリプトが未注入、または旧版の場合は最新版を注入してから送る
async function messageGameTab(tabId, message) {
    try {
        const res = await chrome.tabs.sendMessage(tabId, message);
        if (res !== undefined) return res;
    } catch {
        // 未注入
    }

    try {
        await chrome.scripting.executeScript({
            target: { tabId },
            files: ['content_script.js'],
        });
    } catch {
        return null;
    }

    try {
        return await chrome.tabs.sendMessage(tabId, message);
    } catch {
        return null;
    }
}

async function refreshCurrentPage() {
    const tab = await findGbfTab();
    gbfTabId = tab?.id ?? null;

    // URL はゲーム内のページ送りでは更新されないため、
    // まず実際に表示されているページ状態を取得する。
    if (tab?.id != null) {
        try {
            const res = await messageGameTab(tab.id, { type: 'AF_PAGE_STATE_GET' });
            if (res?.ok && res.state) {
                applyPageState(res.state);
                return;
            }
        } catch {
            // コンテンツスクリプト未注入（拡張機能更新直後など）
        }
    }

    // フォールバック: タブURLから推定
    currentPage = tab ? parseGbfPage(tab.url) : null;
    updatePageNav();
}

// 1ページ分の移動を実行する
async function sendNavigate(page) {
    const url = buildGbfPageUrl(page);
    let tabId = gbfTabId;

    if (tabId == null) {
        const tab = await findGbfTab();
        tabId = tab?.id ?? null;
    }

    if (tabId == null) {
        // ゲームタブが無い場合だけ新規に開く
        const tab = await chrome.tabs.create({ url, active: true });
        gbfTabId = tab?.id ?? null;
        return { ok: true, page, via: 'tab' };
    }

    gbfTabId = tabId;

    // ブックマークレットと同じく、ページ内のURL（ハッシュ）を書き換えて移動する
    lastLoadedPage = null;
    let result = null;
    try {
        result = await messageGameTab(tabId, { type: 'AF_PAGE_NAVIGATE', page });
    } catch {
        // コンテンツスクリプト未注入時
    }

    if (result?.ok) {
        const last = Number(result.last);
        if (Number.isInteger(last) && last > 0) lastPage = last;
        return result;
    }

    // フォールバック: タブURLを更新する
    try {
        await chrome.tabs.update(tabId, { url });
        return { ok: true, page, via: 'url' };
    } catch {
        gbfTabId = null;
        await refreshCurrentPage();
        return { ok: false };
    }
}

// 連打されてもページを取りこぼさないよう、1ページずつ順番に移動する
async function runNavQueue() {
    if (navRunning) return;
    navRunning = true;
    try {
        while (navQueue.length) {
            const page = navQueue.shift();
            const result = await sendNavigate(page);
            if (!result?.ok) continue;
            if (result.via === 'tab' || result.via === 'noop') continue;

            // そのページの一覧が読み込まれる（= 収集フックが動く）まで待つ
            const loaded = Number(result.page) || page;
            if (lastLoadedPage === loaded) continue;
            const timeout = result.via === 'reload' ? 12000 : 5000;
            await waitForLoadedPage(loaded, timeout);
        }
    } finally {
        navRunning = false;
    }
}

function requestNavigate(page) {
    if (!Number.isInteger(page) || page < 1) return;
    const max = getLastPage();
    if (max && page > max) return;

    // 押した瞬間に表示を進める（連打しても1ページずつ）
    currentPage = page;
    updatePageNav();

    navQueue.push(page);
    runNavQueue();
}

btnFirst.addEventListener('click', () => requestNavigate(1));
btnPrev.addEventListener('click', () => {
    if (Number.isInteger(currentPage) && currentPage > 1) requestNavigate(currentPage - 1);
});
btnNext.addEventListener('click', () => {
    const last = getLastPage();
    if (Number.isInteger(currentPage) && (!last || currentPage < last)) {
        requestNavigate(currentPage + 1);
    }
});
btnLast.addEventListener('click', () => {
    const last = getLastPage();
    if (Number.isInteger(last) && last > 0) requestNavigate(last);
});

// ゲーム側で手動ページ移動した場合もボタン状態へ反映する
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (gbfTabId != null && tabId !== gbfTabId) return;
    if (!changeInfo.url || !changeInfo.url.startsWith('https://game.granbluefantasy.jp/')) return;
    gbfTabId = tabId;
    // 連打キュー実行中は、押したページの表示を優先する
    if (isNavigating()) return;
    currentPage = parseGbfPage(changeInfo.url);
    updatePageNav();
});

refreshCurrentPage();

// ---------- UI更新 ----------
function render(p) {
    const { collecting, total, receivedCount, receivedPages, complete } = p;

    // ドット
    dot.className = 'dot' + (complete ? ' done' : collecting ? ' active' : '');

    if (complete) {
        statusText.textContent = chrome.i18n.getMessage('statusComplete');
        pagesLabel.textContent = `${receivedCount} / ${total}`;
        progressWrap.style.display = 'block';
        progressBar.style.width = '100%';
        completeBanner.style.display = 'block';
        pagesMissing.textContent = '';
        btnStart.style.display = 'none';
        btnStop.style.display = 'none';
        btnDl.style.display = '';
        if (autoDlRow) autoDlRow.style.display = 'none';
    } else if (collecting) {
        statusText.textContent = chrome.i18n.getMessage('statusCollecting');
        pagesLabel.textContent = total
            ? `${receivedCount} / ${total}`
            : receivedCount > 0 ? `${receivedCount} ...` : chrome.i18n.getMessage('statusWaiting');
        progressWrap.style.display = total ? 'block' : 'none';
        if (total) progressBar.style.width = `${Math.min(100, receivedCount / total * 100)}%`;
        completeBanner.style.display = 'none';
        btnStart.style.display = 'none';
        btnStop.style.display = '';
        btnDl.style.display = 'none';
        if (autoDlRow) autoDlRow.style.display = 'flex';

        // 欠けているページ
        if (total && receivedCount > 0) {
            const all = Array.from({ length: total }, (_, i) => i + 1);
            const missing = all.filter(p => !receivedPages.includes(p));
            pagesMissing.textContent = missing.length
                ? chrome.i18n.getMessage('pagesMissing', [`${missing.slice(0, 20).join(', ')}${missing.length > 20 ? ' …' : ''}`])
                : '';
        } else {
            pagesMissing.textContent = '';
        }
    } else {
        // idle
        if (receivedCount > 0 && !complete) {
            statusText.textContent = chrome.i18n.getMessage('statusStopped');
            pagesLabel.textContent = total ? `${receivedCount} / ${total}` : `${receivedCount}`;
            progressWrap.style.display = total ? 'block' : 'none';
            if (total) progressBar.style.width = `${Math.min(100, receivedCount / total * 100)}%`;
            btnDl.style.display = '';
            btnStart.innerHTML = chrome.i18n.getMessage('btnResume');
        } else {
            statusText.textContent = chrome.i18n.getMessage('statusWaiting');
            pagesLabel.textContent = '';
            progressWrap.style.display = 'none';
            btnDl.style.display = 'none';
            btnStart.innerHTML = chrome.i18n.getMessage('btnStart');
        }
        completeBanner.style.display = 'none';
        btnStart.style.display = '';
        btnStop.style.display = 'none';
        pagesMissing.textContent = '';
        if (autoDlRow) autoDlRow.style.display = 'flex';
    }

    // 最終ページは収集データの total（data.last）からも取得する
    const totalPages = Number(total);
    collectionLastPage = Number.isInteger(totalPages) && totalPages > 0 ? totalPages : null;
    updatePageNav();
    pagesMissing.title = pagesMissing.textContent;

    // 小送信ボタン：完了または途中データありのとき
    btnSend.style.display = (complete || receivedCount > 0) ? '' : 'none';
}

// ---------- 初期状態の取得 ----------
chrome.runtime.sendMessage({ type: 'GET_PROGRESS' }, (p) => {
    if (p) {
        render(p);
        if (p.filterWarning) showFilterWarning(p.lastFilter);
    }
});

// ---------- リアルタイム更新 ----------
chrome.runtime.onMessage.addListener((msg, sender) => {
    if (msg.type === 'PROGRESS_UPDATE') render(msg.progress);
    if (msg.type === 'FILTER_WARNING') showFilterWarning(msg.filterData);
    if (msg.type === 'AF_PAGE_STATE') {
        // 操作対象のGBFタブ以外からの状態は無視する
        if (sender.tab && gbfTabId != null && sender.tab.id !== gbfTabId) return;
        applyPageState({ page: msg.page, last: msg.last });
    }
});

// ---------- フィルター警告バナー ----------
function showFilterWarning(filterData) {
    if (document.getElementById('filterWarnBanner')) return;

    const banner = document.createElement('div');
    banner.id = 'filterWarnBanner';
    banner.style.cssText = [
        'background:rgba(245,158,11,0.12)',
        'border:1px solid rgba(245,158,11,0.4)',
        'border-radius:8px',
        'padding:0.6rem 1rem',
        'margin-bottom:0.8rem',
        'font-size:0.82rem',
        'line-height:1.6',
        'color:#fbbf24',
        'display:flex',
        'align-items:flex-start',
        'gap:0.4rem',
    ].join(';');

    let debugHtml = '';
    if (filterData) {
        debugHtml = `
            <div style="margin-top:0.4rem; border-top:1px solid rgba(245,158,11,0.2); padding-top:0.4rem;">
                <details>
                    <summary style="cursor:pointer; font-size:0.75rem; color:#94a3b8; outline:none;">[Debug Data]</summary>
                    <pre style="font-size:0.65rem; background:rgba(0,0,0,0.4); padding:0.4rem; border-radius:4px; overflow:auto; max-height:100px; margin:0.4rem 0; color:#e2e8f0; border:1px solid rgba(255,255,255,0.1);">${JSON.stringify(filterData, null, 2)}</pre>
                    <button id="btnCopyDebug" style="font-size:0.65rem; background:#475569; border:none; color:white; padding:2px 8px; border-radius:4px; cursor:pointer; transition:all 0.2s;">Copy JSON</button>
                </details>
            </div>
        `;
    }

    banner.innerHTML = `
        <span style="flex-shrink:0">⚠️</span>
        <span style="flex-grow:1">
            ${chrome.i18n.getMessage('filterWarnTitle')}<br>
            <span style="color:#94a3b8;font-size:0.78rem">${chrome.i18n.getMessage('filterWarnDesc')}</span>
            ${debugHtml}
        </span>
    `;

    // ナビゲーションボタンより下に挿入し、警告表示でボタン位置が動かないようにする
    pageNav.after(banner);

    if (filterData) {
        const btn = document.getElementById('btnCopyDebug');
        btn?.addEventListener('click', () => {
            navigator.clipboard.writeText(JSON.stringify(filterData, null, 2)).then(() => {
                const oldText = btn.textContent;
                btn.textContent = 'Copied!';
                btn.style.background = '#10b981';
                setTimeout(() => {
                    btn.textContent = oldText;
                    btn.style.background = '#475569';
                }, 1000);
            });
        });
    }
}

btnStart.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'START_COLLECTING' });
});

btnStop.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'STOP_COLLECTING' });
});

btnDl.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'DOWNLOAD_NOW' });
});

btnSend.addEventListener('click', () => {
    sendStatus.textContent = chrome.i18n.getMessage('sendRetry', ['']);
    sendStatus.style.color = '#94a3b8';
    chrome.runtime.sendMessage({ type: 'SEND_TO_APP' }, (res) => {
        if (res?.ok) {
            sendStatus.textContent = chrome.i18n.getMessage('sendSuccess');
            sendStatus.style.color = '#10b981';
        } else {
            // Note: res?.reason logic is not cleanly i18n, but since it's an error string,
            // we will fallback to sendFailed message for everything. 
            // In original Japanese it would append the reason but the reason string comes
            // from the background worker. We'll simplify here.
            sendStatus.textContent = res?.reason ? `❌ ${res.reason}` : chrome.i18n.getMessage('sendFailed');
            sendStatus.style.color = '#f87171';
        }
    });
});

btnReset.addEventListener('click', () => {
    if (confirm(chrome.i18n.getMessage('confirmReset'))) {
        chrome.runtime.sendMessage({ type: 'RESET' });
        render({ collecting: false, total: null, receivedCount: 0, receivedPages: [], complete: false });
    }
});

// 自動DLトグル
chrome.runtime.sendMessage({ type: 'GET_AUTO_DL' }, (res) => {
    if (res) chkAutoDl.checked = res.autoDl;
});
chkAutoDl.addEventListener('change', () => {
    chrome.runtime.sendMessage({ type: 'SET_AUTO_DL', value: chkAutoDl.checked });
});

// 接続設定（ポート自動検出／固定ポート）
document.getElementById('openOptions')?.addEventListener('click', (event) => {
    event.preventDefault();
    chrome.runtime.openOptionsPage();
});
