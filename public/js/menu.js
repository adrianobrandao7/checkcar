(function () {
    const MENUS = {
        ADMIN_SUPER: [
            { rotulo: 'Painel', href: '/index.html', icone: 'bi-speedometer2', pronto: true },
            { rotulo: 'Alertas', href: '/alertas.html', icone: 'bi-bell', pronto: true },
            { rotulo: 'Transportadoras', href: '/transportadoras.html', icone: 'bi-building', pronto: true },
            { rotulo: 'Veículos', href: '/veiculos.html', icone: 'bi-bus-front', pronto: true },
            { rotulo: 'Documentos', href: '/documentos.html', icone: 'bi-file-earmark-text', pronto: true, alias: ['/veiculo.html'] },
            { rotulo: 'Vistorias', href: '/vistorias.html', icone: 'bi-clipboard-check', pronto: true },
            { rotulo: 'Relatório', href: '/relatorio.html', icone: 'bi-file-earmark-bar-graph', pronto: true }
        ]
    };

    const caminho = window.location.pathname === '/'
        ? '/index.html'
        : window.location.pathname;

    function htmlMenu(itens) {
        const linhas = itens.map((item) => {
            const miolo =
                `<i class="bi ${item.icone}" aria-hidden="true"></i><span>${item.rotulo}</span>`;

            if (!item.pronto) {
                return `<li><span class="menu-link em-breve" aria-disabled="true" title="Em breve">${miolo}` +
                    '<span class="visually-hidden">(em breve)</span></span></li>';
            }

            const contador = item.contador
                ? '<span class="menu-contador d-none" data-contador="alertas" title="Alertas não lidos"></span>'
                : '';

            const ativo = item.href === caminho || (item.alias || []).includes(caminho);

            return `<li><a class="menu-link${ativo ? ' ativo' : ''}" href="${item.href}"` +
                `${ativo ? ' aria-current="page"' : ''}>${miolo}${contador}</a></li>`;
        });

        return `<ul class="menu-lista">${linhas.join('')}</ul>`;
    }

    function iniciais(nome) {
        const partes = String(nome || '').trim().split(/\s+/).filter(Boolean);

        if (partes.length === 0) {
            return '?';
        }

        const primeira = partes[0][0];
        const ultima = partes.length > 1 ? partes[partes.length - 1][0] : '';

        return (primeira + ultima).toUpperCase();
    }

    function montarEstrutura(usuario, itens) {
        const conteudo = document.getElementById('conteudo');
        const menu = htmlMenu(itens);

        const estrutura = document.createElement('div');
        estrutura.className = 'app';
        estrutura.innerHTML = `
            <aside class="menu" aria-label="Menu principal">
                <p class="marca">CHECKCAR</p>
                <nav>${menu}</nav>
            </aside>
            <div class="app-corpo">
                <header class="topo">
                    <button class="btn btn-outline-secondary d-lg-none" type="button"
                        data-bs-toggle="offcanvas" data-bs-target="#menu-mobile"
                        aria-controls="menu-mobile" aria-label="Abrir menu">
                        <i class="bi bi-list" aria-hidden="true"></i>
                    </button>
                    <div class="topo-usuario">
                        <span class="avatar" aria-hidden="true">${escapar(iniciais(usuario.nome))}</span>
                        <span class="topo-nome d-none d-sm-inline">${escapar(usuario.nome)}</span>
                        <button type="button" class="btn btn-outline-secondary btn-sm" id="botao-sair">
                            <i class="bi bi-box-arrow-right" aria-hidden="true"></i> Sair
                        </button>
                    </div>
                </header>
            </div>`;

        estrutura.querySelector('.app-corpo').appendChild(conteudo);
        document.body.prepend(estrutura);

        document.body.insertAdjacentHTML('beforeend', `
            <div class="offcanvas offcanvas-start menu-offcanvas" data-bs-theme="dark"
                tabindex="-1" id="menu-mobile" aria-labelledby="menu-mobile-titulo">
                <div class="offcanvas-header">
                    <span class="marca" id="menu-mobile-titulo">CHECKCAR</span>
                    <button type="button" class="btn-close" data-bs-dismiss="offcanvas"
                        aria-label="Fechar menu"></button>
                </div>
                <div class="offcanvas-body"><nav>${menu}</nav></div>
            </div>`);

        document.getElementById('botao-sair').addEventListener('click', sair);
    }

    async function sair() {
        try {
            await api('/api/auth/logout', { method: 'POST' });
        } catch (erro) {
            // Mesmo com falha, volta para o login
        }

        window.location.href = '/login.html';
    }

    // Atualiza o contador de alertas não lidos do menu
    async function atualizarContadorAlertas() {
        try {
            const { nao_lidos } = await api('/api/admin/alertas/resumo');

            document.querySelectorAll('[data-contador="alertas"]').forEach((marca) => {
                marca.textContent = nao_lidos > 99 ? '99+' : nao_lidos;
                marca.classList.toggle('d-none', nao_lidos === 0);
            });
        } catch (erro) {
            // O contador é só um complemento; se falhar, o menu segue normal
        }
    }

    window.atualizarContadorAlertas = atualizarContadorAlertas;

    async function iniciar() {
        const conteudo = document.getElementById('conteudo');
        let usuario;

        try {
            usuario = await api('/api/auth/me');
        } catch (erro) {
            // Sessão expirada: o api.js já está levando para o login
            if (erro.status === 401) {
                return new Promise(() => { });
            }

            conteudo.innerHTML =
                `<div class="alert alert-danger m-4" role="alert">${escapar(erro.message)}</div>`;
            document.body.classList.remove('app-carregando');
            return null;
        }

        const itens = MENUS[usuario.perfil] || [];

        montarEstrutura(usuario, itens);

        if (usuario.perfil === 'ADMIN_SUPER') {
            atualizarContadorAlertas();
        }

        if (itens.length === 0) {
            conteudo.innerHTML =
                '<div class="alert alert-info" role="alert">' +
                'Seu acesso ainda não está disponível nesta versão do sistema.</div>';
        }

        document.body.classList.remove('app-carregando');

        return usuario;
    }

    // As telas esperam por isto antes de carregar os próprios dados
    window.sessaoPronta = iniciar();
})();