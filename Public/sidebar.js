(function () {
    const { h, api, toast } = window.PX;
    const body = document.body;
    const sb = document.getElementById('sb');
    const overlay = document.getElementById('sbOverlay');
    const nav = document.getElementById('sbNav');
    const urlBox = document.getElementById('currentApiUrl');
    const mobile = () => window.matchMedia('(max-width: 1024px)').matches;
    const origin = window.location.origin;

    function setOpen(open) {
        if (mobile()) {
            sb.classList.toggle('open', open);
            overlay.classList.toggle('open', open);
        } else {
            body.classList.toggle('sb-collapsed', !open);
        }
    }

    const isOpen = () => (mobile() ? sb.classList.contains('open') : !body.classList.contains('sb-collapsed'));

    document.getElementById('sbToggle').addEventListener('click', () => setOpen(!isOpen()));
    overlay.addEventListener('click', () => setOpen(false));
    const closeOnMobile = () => { if (mobile()) setOpen(false); };

    let activeRoute = null;

    function showRoute(route, btn) {
        const joiner = route.path.includes('?') ? '&' : '?';
        urlBox.textContent = `${origin}${route.path}${joiner}apikey=SUA_API_KEY`;
        urlBox.style.animation = 'none';
        setTimeout(() => { urlBox.style.animation = 'pulse 0.5s'; }, 10);
        if (activeRoute) activeRoute.classList.remove('active');
        activeRoute = btn;
        btn.classList.add('active');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        closeOnMobile();
    }

    urlBox.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(urlBox.textContent);
            toast('Endereço copiado!');
        } catch { toast('Não foi possível copiar', true); }
    });

    const ICONS = {
        home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
        download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
        wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
        sparkles: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>',
        eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
        search: '<path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/>',
        filesearch: '<path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M4.268 21a2 2 0 0 0 1.727 1H18a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v3"/><circle cx="5" cy="14" r="3"/><path d="m9 18-1.5-1.5"/>',
        image: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
        type: '<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" x2="15" y1="20" y2="20"/><line x1="12" x2="12" y1="4" y2="20"/>',
        pen: '<path d="M12 20h9"/><path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z"/>',
        grid: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
        chevron: '<path d="m9 18 6-6-6-6"/>',
        arrowup: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
        receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/>',
        history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
        github: '<path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/><path d="M9 18c-4.51 2-5-2-7-2"/>',
        shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
        logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>'
    };

    const CATEGORY_ICON = { downloads: 'download', tools: 'wrench', ias: 'sparkles', stalkers: 'eye', consultas: 'filesearch', pesquisas: 'search', canvas: 'image', logotipos1: 'type', logotipos2: 'pen' };

    const svg = (name, cls) => {
        const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        el.setAttribute('viewBox', '0 0 24 24');
        el.setAttribute('class', cls || 'ic');
        el.innerHTML = ICONS[name] || ICONS.grid;
        return el;
    };

    const item = (icon, label, opts = {}) => h(opts.href ? 'a' : 'button', { class: `sb-item${opts.active ? ' active' : ''}`, href: opts.href, target: opts.external ? '_blank' : null, rel: opts.external ? 'noopener' : null, onclick: opts.onclick },
        ...(icon ? [svg(icon)] : []),
        h('span', { class: 'name' }, label),
        ...(opts.count != null ? [h('span', { class: 'sb-count' }, String(opts.count))] : []),
        ...(opts.chevron ? [svg('chevron', 'sb-chev')] : []));

    let groups = [];

    function category(cat) {
        const group = h('div', { class: 'sb-group' });
        const head = item(CATEGORY_ICON[cat.id] || 'grid', cat.name, { count: cat.routes.length, chevron: true, onclick: () => {
            const wasOpen = group.classList.contains('open');
            groups.forEach(g => g.classList.remove('open'));
            if (!wasOpen) group.classList.add('open');
        } });
        const sub = h('div', { class: 'sb-sub' });
        cat.routes.forEach(route => {
            const btn = item(null, route.name, { onclick: () => showRoute(route, btn) });
            sub.append(btn);
        });
        group.append(head, sub);
        groups.push(group);
        return group;
    }

    const extras = h('div', {});

    function renderExtras(role) {
        extras.replaceChildren(
            h('div', { class: 'sb-label' }, 'Minha conta'),
            item('arrowup', 'Atualizar plano', { onclick: () => { closeOnMobile(); window.Panel.openPlans(); } }),
            item('receipt', 'Contratações', { onclick: () => { closeOnMobile(); window.Panel.scrollTo('purchasesCard'); } }),
            item('history', 'Uso recente', { onclick: () => { closeOnMobile(); window.Panel.scrollTo('usageCard'); } }),
            ...(['owner', 'admin'].includes(role) ? [item('shield', 'Administração', { href: '/admin' })] : []),
            item('github', 'GitHub do criador', { href: 'https://github.com/PedroMsqta', external: true }));
    }

    nav.append(
        item('home', 'Dashboard', { active: true, onclick: () => { window.scrollTo({ top: 0, behavior: 'smooth' }); closeOnMobile(); } }),
        h('div', { class: 'sb-label' }, "API's"),
        ...apiData.categories.map(category),
        extras);
    renderExtras('user');

    const userBtn = document.getElementById('sbUser');
    const userMenu = document.getElementById('sbUserMenu');
    userMenu.append(h('button', { class: 'sb-item', onclick: async () => {
        await api('/api/auth/logout', 'POST').catch(() => {});
        location.href = '/login';
    } }, svg('logout'), h('span', { class: 'name' }, 'Sair')));
    userBtn.addEventListener('click', (e) => { e.stopPropagation(); userMenu.classList.toggle('open'); });
    document.addEventListener('click', () => userMenu.classList.remove('open'));

    if (mobile()) body.classList.remove('sb-collapsed');

    window.Panel.mount(document.getElementById('panelMount'), (state) => {
        document.getElementById('sbName').textContent = state.usuario.username;
        document.getElementById('sbEmail').textContent = state.usuario.email;
        renderExtras(state.usuario.role);
    });
})();
