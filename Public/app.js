(function () {
    const h = (tag, attrs = {}, ...kids) => {
        const el = document.createElement(tag);
        for (const [k, v] of Object.entries(attrs || {})) {
            if (k === 'class') el.className = v;
            else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
            else if (v !== false && v != null) el.setAttribute(k, v);
        }
        kids.flat().forEach(c => el.append(c instanceof Node ? c : document.createTextNode(c ?? '')));
        return el;
    };

    async function api(path, method = 'GET', body) {
        const res = await fetch(path, {
            method,
            credentials: 'same-origin',
            headers: body ? { 'Content-Type': 'application/json' } : {},
            body: body ? JSON.stringify(body) : undefined
        });
        let data = {};
        try { data = await res.json(); } catch {}
        if (!res.ok) {
            const err = new Error(data.message || data.error || `Erro ${res.status}`);
            err.status = res.status;
            throw err;
        }
        return data;
    }

    function toast(text, isError) {
        const t = h('div', { class: `toast${isError ? ' err' : ''}` }, text);
        document.body.append(t);
        setTimeout(() => t.remove(), 2800);
    }

    function modal(content) {
        const overlay = h('div', { class: 'overlay', onclick: (e) => { if (e.target === overlay) overlay.remove(); } }, content);
        document.body.append(overlay);
        return () => overlay.remove();
    }

    function askReason(title, text, confirmLabel, danger) {
        return new Promise(resolve => {
            const input = h('input', { class: 'field', placeholder: 'Motivo (opcional)', maxlength: '200' });
            let close;
            const done = (v) => { close(); resolve(v); };
            close = modal(h('div', { class: 'modal' },
                h('h3', {}, title), h('p', {}, text), input,
                h('div', { class: 'actions' },
                    h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, onclick: () => done({ reason: input.value.trim() }) }, confirmLabel),
                    h('button', { class: 'btn', onclick: () => done(null) }, 'Cancelar'))));
        });
    }

    const fmtDate = (ms) => ms ? new Date(ms).toLocaleString('pt-BR') : '—';

    window.PX = { h, api, toast, modal, askReason, fmtDate };
})();
