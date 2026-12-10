(function () {
    const el = (id) => document.getElementById(id);

    const LIMITE = 20;

    let registros = [];       // alertas da página atual
    let naoLidosTotal = 0;
    let pagina = 1;
    let total = 0;
    let requisicao = 0;
    let temporizadorBusca = null;
    let temporizadorAviso = null;

    // ----- Avisos -----

    function avisarPagina(texto, tipo) {
        const caixa = el('aviso-pagina');

        caixa.className = `alert alert-${tipo} mt-4`;
        caixa.setAttribute('role', tipo === 'danger' ? 'alert' : 'status');
        caixa.textContent = texto;

        clearTimeout(temporizadorAviso);

        if (tipo === 'success') {
            temporizadorAviso = setTimeout(() => caixa.classList.add('d-none'), 5000);
        }
    }

    function atualizarContadorMenu() {
        if (window.atualizarContadorAlertas) {
            window.atualizarContadorAlertas();
        }
    }

    // ----- Lista -----

    function descreverAviso(dias) {
        if (dias === 0) {
            return 'Aviso do dia do vencimento';
        }

        return `Aviso de ${dias} ${dias === 1 ? 'dia' : 'dias'} antes`;
    }

    // Leva para a tela onde o item é renovado, já preparada
    function destinoRenovar(a) {
        const veiculo = encodeURIComponent(a.veiculo_id);

        return a.tipo === 'VISTORIA'
            ? `/vistorias.html?novo=1&veiculo_id=${veiculo}`
            : `/veiculo.html?id=${veiculo}&enviar=${encodeURIComponent(a.tipo)}`;
    }

    function linha(a) {
        const classeSelo = a.dias_para_vencer < 0 ? 'selo-vencido' : 'selo-alerta';

        const acaoLido = a.lido
            ? '<span class="rotulo-lido">Lido</span>'
            : `<button type="button" class="btn btn-outline-secondary btn-sm"
                data-acao="lido" data-id="${escapar(a.id)}">Marcar como lido</button>`;

        return `
            <li class="${a.lido ? 'lido' : 'nao-lido'}">
                <div class="d-ident">
                    <span class="placa-mini">${escapar(a.placa)}</span>
                    <div class="item-sub mt-1">${escapar(a.transportadora_nome)}</div>
                </div>
                <div class="d-doc">
                    <div class="item-titulo">${escapar(NOMES_ITEM[a.tipo] || a.tipo)}</div>
                    <div class="item-sub">${escapar(descreverAviso(a.dias_antecedencia))}</div>
                </div>
                <div class="d-situacao item-situacao">
                    <span class="selo ${classeSelo}">${escapar(descreverValidade(a.dias_para_vencer))}</span>
                    <small>Validade ${escapar(formatarData(a.data_vencimento))}</small>
                </div>
                <div class="d-acoes">
                    ${acaoLido}
                    <a class="btn btn-primary btn-sm" href="${destinoRenovar(a)}">Renovar</a>
                </div>
            </li>`;
    }

    function filtrosAtivos() {
        return el('busca').value.trim() !== '' ||
            el('filtro-transportadora').value !== '' ||
            el('filtro-tipo').value !== '';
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

        if (el('filtro-tipo').value) {
            consulta.set('tipo', el('filtro-tipo').value);
        }

        if (el('so-nao-lidos').checked) {
            consulta.set('nao_lidos', 'true');
        }

        let dados;
        let resumo;

        try {
            [dados, resumo] = await Promise.all([
                api(`/api/admin/alertas/busca?${consulta}`),
                api('/api/admin/alertas/resumo')
            ]);
        } catch (erro) {
            if (minha !== requisicao) {
                return;
            }

            el('lista').innerHTML = '';
            el('paginacao').classList.add('d-none');
            el('vazio').textContent = 'Não foi possível carregar os alertas.';
            el('vazio').classList.remove('d-none');
            avisarPagina(erro.message, 'danger');
            return;
        }

        // Uma resposta antiga não pode sobrescrever a mais recente
        if (minha !== requisicao) {
            return;
        }

        // A página deixou de existir (por exemplo, depois de marcar como lido)
        if (dados.alertas.length === 0 && pagina > 1) {
            pagina = 1;
            carregar();
            return;
        }

        registros = dados.alertas;
        total = dados.total;
        naoLidosTotal = resumo.nao_lidos;

        el('contagem').textContent =
            `${total} alerta${total === 1 ? '' : 's'}, ` +
            `${naoLidosTotal} não lido${naoLidosTotal === 1 ? '' : 's'} no total`;

        el('botao-todos').disabled = naoLidosTotal === 0;
        el('lista').innerHTML = registros.map(linha).join('');

        const vazio = el('vazio');

        if (registros.length === 0) {
            if (filtrosAtivos()) {
                vazio.textContent = 'Nenhum alerta encontrado com esses filtros.';
            } else if (el('so-nao-lidos').checked) {
                vazio.textContent = naoLidosTotal === 0
                    ? 'Nenhum alerta não lido. Desmarque "Só não lidos" para ver os que você já leu.'
                    : 'Nenhum alerta encontrado.';
            } else {
                vazio.textContent = 'Nenhum alerta no momento. Os avisos aparecem quando um item está a 30 dias ou menos do vencimento.';
            }

            vazio.classList.remove('d-none');
        } else {
            vazio.classList.add('d-none');
        }

        desenharPaginacao();
        atualizarContadorMenu();
    }

    function recomecar() {
        pagina = 1;
        carregar();
    }

    // ----- Ações -----

    async function marcarLido(id, botao) {
        botao.disabled = true;

        try {
            await api(`/api/admin/alertas/${id}/lido`, { method: 'PATCH' });
        } catch (erro) {
            botao.disabled = false;
            avisarPagina(erro.message, 'danger');
            return;
        }

        carregar();
    }

    async function marcarTodos() {
        const botao = el('botao-todos');

        botao.disabled = true;

        try {
            const resposta = await api('/api/admin/alertas/marcar-todos-lidos', { method: 'POST' });

            avisarPagina(
                resposta.marcados === 0
                    ? 'Não havia alertas não lidos.'
                    : `${resposta.marcados} alerta${resposta.marcados === 1 ? '' : 's'} marcado${resposta.marcados === 1 ? '' : 's'} como lido${resposta.marcados === 1 ? '' : 's'}.`,
                'success'
            );
            recomecar();

        } catch (erro) {
            avisarPagina(erro.message, 'danger');
            botao.disabled = false;
        }
    }

    async function verificarAgora() {
        const botao = el('botao-verificar');

        botao.disabled = true;

        try {
            const resposta = await api('/api/admin/alertas/gerar', { method: 'POST' });

            avisarPagina(
                resposta.criados === 0
                    ? 'Verificação concluída. Nenhum alerta novo.'
                    : `Verificação concluída. ${resposta.criados} alerta${resposta.criados === 1 ? ' novo' : 's novos'}.`,
                'success'
            );
            recomecar();

        } catch (erro) {
            avisarPagina(erro.message, 'danger');

        } finally {
            botao.disabled = false;
        }
    }

    // ----- Eventos -----

    el('busca').addEventListener('input', () => {
        clearTimeout(temporizadorBusca);
        temporizadorBusca = setTimeout(recomecar, 300);
    });

    el('filtro-transportadora').addEventListener('change', recomecar);
    el('filtro-tipo').addEventListener('change', recomecar);
    el('so-nao-lidos').addEventListener('change', recomecar);
    el('botao-todos').addEventListener('click', marcarTodos);
    el('botao-verificar').addEventListener('click', verificarAgora);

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

    el('lista').addEventListener('click', (evento) => {
        const botao = evento.target.closest('button[data-acao="lido"]');

        if (botao) {
            marcarLido(botao.dataset.id, botao);
        }
    });

    // Opções do filtro de item
    el('filtro-tipo').insertAdjacentHTML(
        'beforeend',
        Object.keys(NOMES_ITEM)
            .map((tipo) => `<option value="${tipo}">${escapar(NOMES_ITEM[tipo])}</option>`)
            .join('')
    );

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
            if (usuario && usuario.perfil === 'ADMIN_SUPER') {
                await montarFiltroTransportadoras();
                carregar();
            }
        })
        .catch(() => {});
})();