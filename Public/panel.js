(function () {
    const { h, api, toast, modal, askReason, fmtDate } = window.PX;
    let revealed = null;
    let state = null;
    let mountEl = null;
    let onData = null;

async function fetchKey() {
            const r = await api('/api/panel/key');
            return r.key;
        }

        function keyCard() {
            const k = state.chave;
            const masked = '•'.repeat(32);
            const box = h('div', { class: 'key-box' }, k ? (revealed || masked) : 'Nenhuma chave ativa');
            const eyeIcon = h('i', { class: revealed ? 'fas fa-eye-slash' : 'fas fa-eye' });

            const eye = h('button', { class: 'btn icon-btn', title: 'Mostrar ou ocultar', disabled: !k, onclick: async () => {
                try {
                    revealed = revealed ? null : await fetchKey();
                    render();
                } catch (e) { toast(e.message, true); }
            } }, eyeIcon);

            const copy = h('button', { class: 'btn icon-btn', title: 'Copiar', disabled: !k, onclick: async () => {
                try {
                    const key = revealed || await fetchKey();
                    await navigator.clipboard.writeText(key);
                    toast('API Key copiada!');
                } catch (e) { toast('Não foi possível copiar', true); }
            } }, h('i', { class: 'fas fa-copy' }));

            const revoke = h('button', { class: 'btn danger', disabled: !k, onclick: async () => {
                const r = await askReason('Revogar API Key', 'A chave atual para de funcionar imediatamente. Você poderá gerar outra depois.', 'Revogar', true);
                if (!r) return;
                try { await api('/api/panel/key/revoke', 'POST', r); revealed = null; toast('API Key revogada'); load(); } catch (e) { toast(e.message, true); }
            } }, h('i', { class: 'fas fa-ban' }), 'Revogar');

            const renew = h('button', { class: 'btn', onclick: async () => {
                const r = await askReason(k ? 'Renovar API Key' : 'Gerar nova API Key', k ? 'A chave anterior será invalidada e uma nova será criada. Plano e saldo não mudam.' : 'Uma nova chave será criada.', k ? 'Renovar' : 'Gerar');
                if (!r) return;
                try { await api('/api/panel/key/renew', 'POST', r); revealed = null; toast('Nova API Key gerada'); load(); } catch (e) { toast(e.message, true); }
            } }, h('i', { class: 'fas fa-rotate' }), k ? 'Renovar' : 'Gerar nova');

            return h('div', { class: 'card' },
                h('h2', {}, h('i', { class: 'fas fa-key' }), 'API Key'),
                h('p', { class: 'sub' }, k ? `Criada em ${fmtDate(k.created_at)}. Envie no header x-api-key ou no parâmetro apikey.` : 'Sua chave foi revogada. Gere uma nova para voltar a usar a API.'),
                h('div', { class: 'key-row' }, box, eye, copy),
                h('div', { class: 'actions' }, renew, revoke));
        }

        function planCard() {
            const c = state.conta;
            const stat = (v, l) => h('div', { class: 'stat' }, h('b', {}, String(v)), h('span', {}, l));
            return h('div', { class: 'card' },
                h('h2', {}, h('i', { class: 'fas fa-gauge-high' }), 'Plano e requests'),
                h('p', { class: 'sub' }, c.plano_ativo ? `Válido até ${fmtDate(c.expira_em)} (${c.dias_restantes} dia(s))` : 'Sem plano ativo'),
                h('div', { class: 'stats' },
                    stat(c.disponiveis.toLocaleString('pt-BR'), 'Disponíveis'),
                    stat(c.utilizadas.toLocaleString('pt-BR'), 'Utilizadas'),
                    stat(c.total.toLocaleString('pt-BR'), 'Total'),
                    stat(c.dias_restantes, 'Dias restantes')),
                h('button', { class: 'btn primary', onclick: openPlans }, h('i', { class: 'fas fa-arrow-up' }), 'Atualizar plano'));
        }

        function openPlans() {
            let close;
            const list = state.planos.map(p => h('div', { class: 'plan' },
                h('div', {}, h('b', {}, p.name), h('div', { class: 'sub', style: 'margin:0' }, `+${p.requests.toLocaleString('pt-BR')} requests · +${p.days} dias`),
                    h('div', { class: 'sub', style: 'margin:0' }, p.price_cents == null ? 'Preço sob consulta' : `R$ ${(p.price_cents / 100).toFixed(2).replace('.', ',')}`)),
                h('button', { class: 'btn primary', onclick: async () => {
                    try {
                        const r = await api('/api/panel/plans/checkout', 'POST', { planId: p.id });
                        close();
                        toast(r.message);
                        load();
                    } catch (e) { toast(e.message, true); }
                } }, 'Contratar')));
            close = modal(h('div', { class: 'modal' },
                h('h3', {}, 'Atualizar plano'),
                h('p', {}, 'O novo plano é somado ao seu saldo e à sua validade atuais, depois da confirmação do pagamento.'),
                h('div', { class: 'plans' }, list.length ? list : h('p', {}, 'Nenhum plano disponível.')),
                h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => close() }, 'Fechar'))));
        }

        const statusBadge = (s) => h('span', { class: `badge ${s === 'confirmed' ? 'ok' : s === 'pending' ? 'wait' : 'bad'}` },
            { confirmed: 'Confirmada', pending: 'Pendente', cancelled: 'Cancelada' }[s] || s);

        function table(headers, rows) {
            return h('div', { class: 'table-wrap' }, h('table', {},
                h('thead', {}, h('tr', {}, headers.map(t => h('th', {}, t)))),
                h('tbody', {}, rows.map(r => h('tr', {}, r.map(c => h('td', {}, c)))))));
        }

        function purchasesCard() {
            return h('div', { class: 'card', id: 'purchasesCard' }, h('h2', {}, h('i', { class: 'fas fa-receipt' }), 'Contratações'),
                state.compras.length ? table(['Plano', 'Requests', 'Dias', 'Status', 'Data'],
                    state.compras.map(c => [c.plan_name, `+${c.requests}`, `+${c.days}`, statusBadge(c.status), fmtDate(c.created_at)]))
                    : h('p', { class: 'sub' }, 'Nenhuma contratação ainda.'));
        }

        function usageCard() {
            return h('div', { class: 'card', id: 'usageCard' }, h('h2', {}, h('i', { class: 'fas fa-clock-rotate-left' }), 'Uso recente'),
                state.uso.length ? table(['Rota', 'Status', 'Data'], state.uso.map(u => [u.route, String(u.status), fmtDate(u.created_at)]))
                    : h('p', { class: 'sub' }, 'Nenhuma requisição feita ainda.'));
        }


    function render() {
        mountEl.replaceChildren(keyCard(), planCard(), purchasesCard(), usageCard());
    }

    async function load() {
        try {
            state = await api('/api/panel/summary');
            render();
            if (onData) onData(state);
        } catch (e) {
            if (e.status === 401) location.href = '/login';
            else toast(e.message, true);
        }
    }

    window.Panel = {
        mount(el, cb) { mountEl = el; onData = cb; return load(); },
        openPlans() { if (state) openPlans(); },
        scrollTo(id) { const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    };
})();
