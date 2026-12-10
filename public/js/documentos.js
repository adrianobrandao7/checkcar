(function () {
    const el = (id) => document.getElementById(id);

    const LIMITE = 20;

    const ITENS = [
        { tipo: 'CRLV', rotulo: 'CRLV' },
        { tipo: 'LAUDO_TECNICO', rotulo: 'Laudo' },
        { tipo: 'LICENCA_VIAGEM', rotulo: 'Licença' },
        { tipo: 'APOLICE', rotulo: 'Apólice' },
        { tipo: 'VISTORIA', rotulo: 'Vistoria' }
    ];

    // Links antigos (Painel e Alertas) levam direto ao quadro do documento
    const params = new URLSearchParams(window.location.search);
    const veiculoAntigo = params.get('veiculo_id') || '';

    if (params.get('novo') === '1' && /^\d+$/.test(veiculoAntigo)) {
        const tipo = params.get('tipo');

        window.location.replace(
            `/veiculo.html?id=${veiculoAntigo}` +
            (tipo ? `&enviar=${encodeURIComponent(tipo)}` : '')
        );
        return;
    }

    let pagina = 1;
    let total = 0;
    let requisicao = 0;
    let temporizadorBusca = null;

    // ----- Lista -----

    function chip(item, dados) {
        const nome = NOMES_ITEM[item.tipo];
        let classe;
        let icone;
        let texto;

        if (!dados) {
            classe = 'chip-pendente';
            icone = 'bi-dash-circle-fill';
            texto = 'sem cadastro';
        } else if (dados.dias_para_vencer < 0) {
            classe = 'chip-vencido';
            icone = 'bi-x-circle-fill';
            texto = descreverValidade(dados.dias_para_vencer).toLowerCase();
        } else if (dados.dias_para_vencer <= 30) {
            classe = 'chip-alerta';
            icone = 'bi-exclamation-triangle-fill';
            texto = descreverValidade(dados.dias_para_vencer).toLowerCase();
        } else {
            classe = 'chip-ok';
            icone = 'bi-check-circle-fill';
            texto = `válido até ${formatarData(dados.data_validade)}`;
        }

        return `<span class="chip ${classe}" title="${escapar(nome)}: ${escapar(texto)}">` +
            `<i class="bi ${icone}" aria-hidden="true"></i>${escapar(item.rotulo)}` +
            `<span class="visually-hidden">: ${escapar(texto)}</span></span>`;
    }

    function linha(v) {
        const chips = ITENS.map((item) => chip(item, v.itens[item.tipo])).join('');
        const passageiros = `${v.qtd_passageiros} ${Number(v.qtd_passageiros) === 1 ? 'passageiro' : 'passageiros'}`;

        return `
            <li>
                <a class="frota-linha" href="/veiculo.html?id=${encodeURIComponent(v.id)}">
                    <div>
                        <span class="placa-mini">${escapar(v.placa)}</span>
                        <div class="item-sub mt-1">${escapar(v.transportadora_nome)}</div>
                        <div class="item-sub">${escapar(passageiros)}</div>
                    </div>
                    <div class="frota-chips">${chips}</div>
                    <i class="bi bi-chevron-right frota-seta" aria-hidden="true"></i>
                </a>
            </li>`;
    }

    function filtrosAtivos() {
        return el('busca').value.trim() !== '' ||
            el('filtro-transportadora').value !== '' ||
            el('filtro-situacao').value !== '';
    }

    function desenharPaginacao() {
        const paginas = Math.max(Math.ceil(total / LIMITE), 1);

        el('paginacao').classList.toggle('d-none', paginas <= 1);
        el('pag-info').textContent = `Página ${pagina} de ${paginas}`;
        el('pag-anterior').disabled = pagina <= 1;
        el('pag-proxima').disabled = pagina >= paginas;
    }

    async function carregar() {
        const minha = ++requisicao;
        const consulta = new URLSearchParams({
            pagina: String(pagina),
            limite: String(LIMITE)
        });

        const busca = el('busca').value.trim();

        if (busca) {
            consulta.set('busca', busca);
        }

        if (el('filtro-transportadora').value) {
            consulta.set('transportadora_id', el('filtro-transportadora').value);
        }

        if (el('filtro-situacao').value) {
            consulta.set('situacao', el('filtro-situacao').value);
        }

        el('aviso-pagina').classList.add('d-none');

        let dados;

        try {
            dados = await api(`/api/admin/documentos/resumo?${consulta}`);
        } catch (erro) {
            if (minha !== requisicao) {
                return;
            }

            el('lista').innerHTML = '';
            el('paginacao').classList.add('d-none');
            el('vazio').textContent = 'Não foi possível carregar os veículos.';
            el('vazio').classList.remove('d-none');

            el('aviso-pagina').className = 'alert alert-danger mt-4';
            el('aviso-pagina').setAttribute('role', 'alert');
            el('aviso-pagina').textContent = erro.message;
            return;
        }

        // Uma resposta antiga não pode sobrescrever a mais recente
        if (minha !== requisicao) {
            return;
        }

        // A página deixou de existir (por exemplo, depois de filtrar)
        if (dados.veiculos.length === 0 && pagina > 1) {
            pagina = 1;
            carregar();
            return;
        }

        total = dados.total;

        el('contagem').textContent = total === 0
            ? ''
            : `${total} veículo${total === 1 ? '' : 's'}`;

        el('lista').innerHTML = dados.veiculos.map(linha).join('');

        const vazio = el('vazio');

        if (dados.veiculos.length === 0) {
            vazio.innerHTML = filtrosAtivos()
                ? 'Nenhum veículo encontrado com esses filtros.'
                : 'Nenhum veículo ativo cadastrado ainda. Cadastre em <a href="/veiculos.html">Veículos</a>.';
            vazio.classList.remove('d-none');
        } else {
            vazio.classList.add('d-none');
        }

        desenharPaginacao();
    }

    function recomecar() {
        pagina = 1;
        carregar();
    }

    // ----- Eventos -----

    el('busca').addEventListener('input', () => {
        clearTimeout(temporizadorBusca);
        temporizadorBusca = setTimeout(recomecar, 300);
    });

    el('filtro-transportadora').addEventListener('change', recomecar);
    el('filtro-situacao').addEventListener('change', recomecar);

    el('pag-anterior').addEventListener('click', () => {
        if (pagina > 1) {
            pagina -= 1;
            carregar();
        }
    });

    el('pag-proxima').addEventListener('click', () => {
        pagina += 1;
        carregar();
    });

    async function montarFiltroTransportadoras() {
        try {
            const transportadoras = await api('/api/admin/transportadoras');

            el('filtro-transportadora').insertAdjacentHTML(
                'beforeend',
                transportadoras
                    .filter((t) => t.ativo)
                    .map((t) => `<option value="${escapar(t.id)}">${escapar(t.nome)}</option>`)
                    .join('')
            );
        } catch (erro) {
            // Sem o filtro a lista continua funcionando
        }
    }

    window.sessaoPronta
        .then(async (usuario) => {
            if (!usuario || usuario.perfil !== 'ADMIN_SUPER') {
                return;
            }

            await montarFiltroTransportadoras();
            carregar();
        })
        .catch(() => {});
})();