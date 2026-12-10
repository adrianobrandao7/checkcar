(function () {
    const el = (id) => document.getElementById(id);

    function plural(n, singular, pluralTexto) {
        return `${n} ${n === 1 ? singular : pluralTexto}`;
    }

    function linhaItem(item) {
        let selo;
        let detalhe;

        if (item.status === 'SEM_CADASTRO') {
            selo = '<span class="selo selo-pendente">Sem cadastro</span>';

            const veiculo = encodeURIComponent(item.veiculo_id);
            const destino = item.tipo === 'VISTORIA'
                ? `/vistorias.html?novo=1&veiculo_id=${veiculo}`
                : `/veiculo.html?id=${veiculo}&enviar=${encodeURIComponent(item.tipo)}`;

            detalhe = `<a href="${destino}">${item.tipo === 'VISTORIA' ? 'Registrar vistoria' : 'Cadastrar documento'}</a>`;
        } else {
            const classe = item.status === 'VENCIDO' ? 'selo-vencido' : 'selo-alerta';

            selo = `<span class="selo ${classe}">${escapar(descreverValidade(item.dias))}</span>`;
            detalhe = escapar(`Validade ${formatarData(item.data_validade)}`);
        }

        return `
            <li>
                <span class="placa-mini">${escapar(item.placa)}</span>
                <div>
                    <div class="item-titulo">${escapar(NOMES_ITEM[item.tipo] || item.tipo)}</div>
                    <div class="item-sub">${escapar(item.transportadora_nome)}</div>
                </div>
                <div class="item-situacao">${selo}<small>${detalhe}</small></div>
            </li>`;
    }

    function desenhar(d) {
        el('n-vencido').textContent = d.vencidos;
        el('n-alerta').textContent = d.a_vencer;
        el('n-ok').textContent = d.em_dia;
        el('n-pendente').textContent = d.sem_cadastro;

        const totalItens = d.vencidos + d.a_vencer + d.em_dia + d.sem_cadastro;
        const barra = el('barra');

        el('barra-vencido').style.flexGrow = d.vencidos;
        el('barra-alerta').style.flexGrow = d.a_vencer;
        el('barra-ok').style.flexGrow = d.em_dia;
        el('barra-pendente').style.flexGrow = d.sem_cadastro;
        barra.setAttribute(
            'aria-label',
            `${d.vencidos} vencidos, ${d.a_vencer} a vencer, ` +
            `${d.em_dia} em dia, ${d.sem_cadastro} sem cadastro`
        );
        barra.classList.toggle('d-none', totalItens === 0);

        el('resumo-frota').textContent =
            `${plural(d.transportadoras_ativas, 'transportadora ativa', 'transportadoras ativas')} ` +
            `e ${plural(d.veiculos_ativos, 'veículo ativo', 'veículos ativos')}`;

        const lista = el('lista-atencao');
        const vazio = el('vazio-atencao');
        const nota = el('nota-atencao');

        el('resumo-atencao').textContent = d.total_atencao > 0
            ? plural(d.total_atencao, 'item', 'itens')
            : '';

        lista.innerHTML = d.atencao.map(linhaItem).join('');

        if (d.veiculos_ativos === 0) {
            vazio.textContent = 'Nenhum veículo ativo cadastrado ainda.';
            vazio.classList.remove('d-none');
        } else if (d.total_atencao === 0) {
            vazio.textContent = 'Tudo em dia. Nenhum item vencido, perto de vencer ou sem cadastro.';
            vazio.classList.remove('d-none');
        } else {
            vazio.classList.add('d-none');
        }

        if (d.total_atencao > d.atencao.length) {
            nota.textContent =
                `Mostrando os ${d.atencao.length} mais urgentes de ${d.total_atencao}. ` +
                'Use Documentos e Alertas para ver o restante.';
            nota.classList.remove('d-none');
        } else {
            nota.classList.add('d-none');
        }
    }

    async function carregar() {
        el('erro-painel').classList.add('d-none');
        el('tentar-novamente').classList.add('d-none');

        try {
            desenhar(await api('/api/admin/painel'));

        } catch (erro) {
            el('erro-painel').textContent = erro.message;
            el('erro-painel').classList.remove('d-none');
            el('tentar-novamente').classList.remove('d-none');
            el('resumo-frota').textContent = '';
            el('vazio-atencao').textContent = 'Não foi possível carregar os dados.';
            el('vazio-atencao').classList.remove('d-none');
        }
    }

    el('data-hoje').textContent = new Intl.DateTimeFormat('pt-BR', {
        dateStyle: 'full',
        timeZone: 'America/Fortaleza'
    }).format(new Date());

    el('tentar-novamente').addEventListener('click', carregar);

    window.sessaoPronta
        .then((usuario) => {
            if (usuario && usuario.perfil === 'ADMIN_SUPER') {
                carregar();
            }
        })
        .catch(() => {});
})();