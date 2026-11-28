(function () {
    const FAQ = [
        ['Algum recurso deixou de funcionar, o que eu faço?', 'Os recursos dependem dos sites originais, que mudam com frequência. Se algo parar, fale com o criador pelo e-mail do rodapé para ajustarmos.'],
        ['Os requests acumulam?', 'Sim. Ao contratar um novo plano, os requests e os dias são somados ao que você ainda tem, sem perder o saldo anterior.'],
        ['Como funciona o pagamento?', 'Você escolhe o plano no painel e o pagamento é confirmado pelo administrador. Depois da confirmação, o saldo e a validade são atualizados na hora.'],
        ['Posso renovar ou trocar minha API Key?', 'Pode. No painel você revoga ou renova a chave quando quiser. A anterior deixa de funcionar na hora e seu plano continua igual.']
    ];

    const el = (tag, cls, text) => {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
    };

    const faq = document.getElementById('faq');
    FAQ.forEach(([q, a]) => {
        const item = el('div', 'faq-item');
        const btn = el('button', 'faq-q');
        btn.append(el('span', null, q), el('i', 'fas fa-chevron-down'));
        btn.addEventListener('click', () => {
            const open = item.classList.contains('open');
            faq.querySelectorAll('.faq-item').forEach(i => i.classList.remove('open'));
            if (!open) item.classList.add('open');
        });
        item.append(btn, el('div', 'faq-a', a));
        faq.append(item);
    });

    const box = document.getElementById('plans');
    fetch('/api/plans').then(r => r.json()).then(({ planos }) => {
        if (!planos || !planos.length) {
            box.append(el('p', 'plans-empty', 'Os planos serão divulgados em breve.'));
            return;
        }
        planos.forEach((p, i) => {
            const card = el('div', `plan-card${i === 1 ? ' pop' : ''}`);
            const price = el('div', 'price', p.price_cents == null ? 'Sob consulta' : `R$ ${(p.price_cents / 100).toFixed(2).replace('.', ',')}`);
            price.append(el('small', null, ` / ${p.days} dias`));
            const list = el('ul');
            [`${p.requests.toLocaleString('pt-BR')} requests`, 'Acesso a todos os recursos', 'Requests e dias acumulam'].forEach(t => {
                const li = el('li');
                li.append(el('i', 'fas fa-check'), document.createTextNode(t));
                list.append(li);
            });
            const link = el('a', null, 'Selecionar');
            link.href = '/login';
            card.append(el('h3', null, p.name), price, list, link);
            box.append(card);
        });
    }).catch(() => box.append(el('p', 'plans-empty', 'Não foi possível carregar os planos.')));
})();
