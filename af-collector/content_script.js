/**
 * content_script.js
 * 分離ワールド（Isolated World）で動作。
 * 1. page_world.js をページコンテキストに注入する
 * 2. ページワールドから来たデータを background.js へ転送する
 * 3. background.js / popup.js からの指示をページワールドへ中継する
 */

(function () {
    // 二重注入防止（IIFE内なので旧版が残っていても再実行できる）
    if (window.__AF_CONTENT_SCRIPT_V3__) return;
    window.__AF_CONTENT_SCRIPT_V3__ = true;

    // page_world.js をメインワールドに注入
    const script = document.createElement('script');
    script.src = chrome.runtime.getURL('page_world.js') + '?v=3';
    document.documentElement.appendChild(script);
    script.remove();

    // ページワールドへの要求（応答付き）
    // 注入直後は page_world のリスナー登録が間に合わないことがあるため、
    // 応答が来るまで同じ要求を再送する。
    function requestPageWorld(request, payload, timeoutMs = 1200) {
        return new Promise((resolve) => {
            const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
            let timer = null;
            let retry = null;
            const finish = (value) => {
                if (timer) clearTimeout(timer);
                if (retry) clearInterval(retry);
                window.removeEventListener('message', onMessage);
                resolve(value);
            };
            const onMessage = (event) => {
                if (event.source !== window) return;
                const data = event.data;
                if (!data || data.type !== 'AF_COLLECTOR_REPLY_V3' || data.id !== id) return;
                finish(data.payload || null);
            };
            const send = () => window.postMessage(
                { type: 'AF_COLLECTOR_REQUEST_V3', id, request, payload },
                '*'
            );

            window.addEventListener('message', onMessage);
            send();
            // 状態取得は再送してよいが、ページ移動は二重実行しないよう再送しない
            if (request === 'GET_PAGE_STATE') retry = setInterval(send, 250);
            timer = setTimeout(() => finish(null), timeoutMs);
        });
    }

    // 収集中に拡張機能が再読み込みされた場合に備え、状態を復元する
    function restoreCollectingState() {
        chrome.runtime.sendMessage({ type: 'GET_COLLECTING' }, (res) => {
            if (res?.collecting) {
                window.postMessage({ type: 'AF_COLLECTOR_SET_STATE', collecting: true }, '*');
            }
        });
    }

    // ページワールド → background / popup へデータ転送
    window.addEventListener('message', (event) => {
        if (event.source !== window) return;
        const data = event.data;
        if (!data || typeof data !== 'object') return;

        if (data.type === 'AF_COLLECTOR_DATA') {
            chrome.runtime.sendMessage({
                type: 'PAGE_DATA',
                page: data.page,
                data: data.data,
            }).catch(() => { });
        } else if (data.type === 'AF_COLLECTOR_PAGE_STATE') {
            chrome.runtime.sendMessage({
                type: 'AF_PAGE_STATE',
                page: data.page,
                last: data.last,
            }).catch(() => { });
        } else if (data.type === 'AF_COLLECTOR_READY') {
            restoreCollectingState();
        }
    });

    // background / popup からの指示を処理
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
        if (msg.type === 'SET_COLLECTING') {
            window.postMessage({ type: 'AF_COLLECTOR_SET_STATE', collecting: msg.collecting }, '*');
            return false;
        }

        // ポップアップのページ移動ボタン
        // 旧バージョンのコンテンツスクリプトと衝突しないよう、
        // メッセージ種別を分けている。
        if (msg.type === 'AF_PAGE_STATE_GET') {
            requestPageWorld('GET_PAGE_STATE').then((state) => {
                sendResponse({ version: 3, ok: !!state, state: state || null });
            });
            return true;
        }

        if (msg.type === 'AF_PAGE_NAVIGATE') {
            requestPageWorld('NAVIGATE', { page: msg.page }).then((result) => {
                const payload = result || { ok: false, reason: 'no-response' };
                sendResponse({ version: 3, ...payload });
            });
            return true;
        }

        return false;
    });
})();
