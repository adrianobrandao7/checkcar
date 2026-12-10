(function () {
    const el = (id) => document.getElementById(id);

    let alertas = [];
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

    // Leva para a tela onde o item é renovado, já preenchida
    function destinoRenovar(a) {
        const veiculo = encodeURIComponent(a.veiculo_id);

        return a.tipo === 'VISTORIA'
            ? `/vistorias.html?novo=1&veiculo_id=${veiculo}`
            : `/documentos.html?novo=1&veiculo_id=${veiculo}&tipo=${encodeURIComponent(a.tipo)}`;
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

    function desenhar() {
        const termo = normalizar(el('busca').value.trim());
        const termoPlaca = termo.replace(/[^a-z0-9]/g, '');
        const soNaoLidos = el('so-nao-lidos').checked;
        const naoLidos = alertas.filter((a) => !a.lido).length;

        const filtrados = alertas.filter((a) => {
            if (soNaoLidos && a.lido) {
                return false;
            }

            if (!termo) {
                return true;
            }

            return (termoPlaca !== '' && normalizar(a.placa).includes(termoPlaca)) ||
                normalizar(a.transportadora_nome).includes(termo) ||
                normalizar(NOMES_ITEM[a.tipo]).includes(termo);
        });

        const vazio = el('vazio');

        el('contagem').textContent = alertas.length === 0
            ? ''
            : `${naoLidos} não lido${naoLidos === 1 ? '' : 's'} de ${alertas.length}`;

        el('botao-todos').disabled = naoLidos === 0;
        el('lista').innerHTML = filtrados.map(linha).join('');

        if (alertas.length === 0) {
            vazio.textContent = 'Nenhum alerta no momento. Os avisos aparecem quando um item está a 30 dias ou menos do vencimento.';
            vazio.classList.remove('d-none');
        } else if (filtrados.length === 0) {
            vazio.textContent = soNaoLidos && !termo
                ? 'Nenhum alerta não lido. Desmarque "Só não lidos" para ver os que você já leu.'
                : 'Nenhum alerta encontrado com esses filtros.';
            vazio.classList.remove('d-none');
        } else {
            vazio.classList.add('d-none');
        }
    }

    async function carregar() {
        try {
            alertas = await api('/api/admin/alertas');
            desenhar();
            atualizarContadorMenu();

        } catch (erro) {
            el('lista').innerHTML = '';
            el('vazio').textContent = 'Não foi possível carregar os alertas.';
            el('vazio').classList.remove('d-none');
            avisarPagina(erro.message, 'danger');
        }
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

        const alerta = alertas.find((a) => a.id === id);

        if (alerta) {
            alerta.lido = true;
        }

        desenhar();
        atualizarContadorMenu();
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
            carregar();

        } catch (erro) {
            avisarPagina(erro.message, 'danger');
            desenhar();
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
            await carregar();

        } catch (erro) {
            avisarPagina(erro.message, 'danger');

        } finally {
            botao.disabled = false;
        }
    }

    // ----- Eventos -----

    el('busca').addEventListener('input', desenhar);
    el('so-nao-lidos').addEventListener('change', desenhar);
    el('botao-todos').addEventListener('click', marcarTodos);
    el('botao-verificar').addEventListener('click', verificarAgora);

    el('lista').addEventListener('click', (evento) => {
        const botao = evento.target.closest('button[data-acao="lido"]');

        if (botao) {
            marcarLido(botao.dataset.id, botao);
        }
    });

    window.sessaoPronta
        .then((usuario) => {
            if (usuario && usuario.perfil === 'ADMIN_SUPER') {
                carregar();
            }
        })
        .catch(() => {});
})();