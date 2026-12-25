/**
 * page_world.js
 * ページワールド（GBFのメインJSコンテキスト）で動作し、
 * rest/artifact/list/N のXHRレスポンスを傍受して
 * content_script.js へ postMessage で転送する。
 *
 * ページ移動は、ユーザーがブックマークレットで
 * location.hash を書き換えるのと同じ方法（URL遷移）で行う。
 * ゲーム内部のビューやページャーは直接操作しない。
 */

(function () {
    // 二重インストール防止（バージョン付き）
    if (window.__AF_COLLECTOR_PAGE_WORLD_V3__) return;
    window.__AF_COLLECTOR_PAGE_WORLD_V3__ = true;

    let collecting = false;

    // 直近に読み込まれた AF 一覧のページ情報（XHR から取得）
    let lastListPage = null;
    let lastListLast = null;

    // ---------- アーティファクト一覧の状態（読み取りのみ） ----------
    // 一覧画面（view/listall/index）は listArtifactView を持ち、
    // その page / store.last が現在ページ・最終ページにあたる。
    // ここでは状態表示のために参照するだけで、操作には使わない。
    function getArtifactView() {
        const view = window.Game && window.Game.view;
        if (!view || !view.listArtifactView) return null;
        return view;
    }

    function readPageState() {
        const view = getArtifactView();
        let page = null;
        let last = lastListLast;

        if (view) {
            const art = view.listArtifactView;
            if (view.selected_item === 'artifact') {
                page = Number(art.page) || null;
            }
            const storeLast = art.store ? Number(art.store.last) : NaN;
            if (Number.isInteger(storeLast) && storeLast > 0) last = storeLast;
        } else if (Number.isInteger(lastListPage) && lastListPage > 0) {
            // ゲーム側のビューがまだ取得できない場合は、XHR から得た値を使う
            page = lastListPage;
        }

        return { hasList: !!view, active: !!view && view.selected_item === 'artifact', page, last };
    }

    // ---------- ページ移動（ブックマークレット方式） ----------
    function readLastPage() {
        const view = getArtifactView();
        if (view) {
            const storeLast = view.listArtifactView.store
                ? Number(view.listArtifactView.store.last)
                : NaN;
            if (Number.isInteger(storeLast) && storeLast > 0) return storeLast;
        }
        return Number.isInteger(lastListLast) && lastListLast > 0 ? lastListLast : null;
    }

    // 現在表示されているページ（読み取りのみ）
    function readCurrentPage() {
        const view = getArtifactView();
        if (view && view.selected_item === 'artifact') {
            const artPage = Number(view.listArtifactView.page);
            if (Number.isInteger(artPage) && artPage > 0) return artPage;
        }
        if (Number.isInteger(lastListPage) && lastListPage > 0) return lastListPage;
        return null;
    }

    function navigateToPage(rawPage) {
        const page = parseInt(rawPage, 10);
        if (!Number.isInteger(page) || page < 1) {
            return { ok: false, reason: 'invalid-page' };
        }

        const last = readLastPage();
        const target = last ? Math.min(page, last) : page;
        const fragment = `list/0/${target}/0/4`;
        const hash = `#${fragment}`;

        lastListPage = target;

        if (window.location.hash !== hash) {
            // ブックマークレットと同じく、URL（ハッシュ）を書き換えて遷移する
            window.location.hash = fragment;
            return { ok: true, page: target, last, via: 'hash' };
        }

        // すでに同じURLを開いている場合
        const current = readCurrentPage();
        if (current === target) {
            // 目的のページを表示済みなので、そのまま
            return { ok: true, page: target, last, via: 'noop' };
        }

        // URLは同じなのに表示中のページが違う（ゲーム内で手動ページ送りした等）。
        // ブックマークレットで同じURLを開き直したときと同じく再読み込みする。
        window.location.reload();
        return { ok: true, page: target, last, via: 'reload' };
    }

    // content_script からの要求に応答する
    window.addEventListener('message', (e) => {
        if (e.source !== window) return;
        const data = e.data;
        if (!data || typeof data !== 'object') return;

        if (data.type === 'AF_COLLECTOR_SET_STATE') {
            collecting = data.collecting;
            return;
        }

        if (data.type === 'AF_COLLECTOR_REQUEST_V3') {
            let payload = null;
            if (data.request === 'GET_PAGE_STATE') {
                payload = readPageState();
            } else if (data.request === 'NAVIGATE') {
                payload = navigateToPage(data.payload && data.payload.page);
            }
            window.postMessage(
                { type: 'AF_COLLECTOR_REPLY_V3', id: data.id, payload },
                '*'
            );
        }
    });

    function reportPageState(page, data) {
        const last = data && data.last != null ? Number(data.last) : null;
        lastListPage = Number.isInteger(page) && page > 0 ? page : lastListPage;
        if (Number.isInteger(last) && last > 0) lastListLast = last;
        window.postMessage(
            { type: 'AF_COLLECTOR_PAGE_STATE', page, last },
            '*'
        );
    }

    // content_script に準備完了を通知する（収集状態の復元用）
    window.postMessage({ type: 'AF_COLLECTOR_READY' }, '*');

    // XHR フック
    const _open = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url, ...rest) {
        const match = String(url).match(/\/rest\/artifact\/list\/(\d+)/);
        if (match) {
            const page = parseInt(match[1], 10);
            this.addEventListener('load', function () {
                try {
                    const data = JSON.parse(this.responseText);
                    // 収集中でなくても現在ページ・最終ページを通知する
                    reportPageState(page, data);
                    if (!collecting) return;
                    window.postMessage(
                        { type: 'AF_COLLECTOR_DATA', page, data },
                        '*'
                    );
                } catch (_) { /* JSON parse error — ignore */ }
            });
        }
        return _open.call(this, method, url, ...rest);
    };

    // fetch フック（GBFが fetch を使う場合の保険）
    const _fetch = window.fetch;
    window.fetch = async function (input, init) {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const match = String(url).match(/\/rest\/artifact\/list\/(\d+)/);
        const response = await _fetch.call(this, input, init);
        if (match) {
            const page = parseInt(match[1], 10);
            response.clone().json().then(data => {
                reportPageState(page, data);
                if (collecting) {
                    window.postMessage({ type: 'AF_COLLECTOR_DATA', page, data }, '*');
                }
            }).catch(() => { });
        }
        return response;
    };
})();
