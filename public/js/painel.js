(function () {
    const TIPOS = ['CRLV', 'LAUDO_TECNICO', 'LICENCA_VIAGEM', 'APOLICE', 'VISTORIA'];
    const LIMITE_LISTA = 15;
    const ORDEM = { VENCIDO: 0, A_VENCER: 1, SEM_CADASTRO: 2 };

    const el = (id) => document.getElementById(id);

    function plural(n, singular, pluralTexto) {
        return `${n} ${n === 1 ? singular : pluralTexto}`;
    }

    // Junta documentos, vistorias e o que falta cadastrar, só de veículos ativos
    function montarItens(veiculos, documentos, vistorias) {
        const ativos = new Map(
            veiculos.filter((v) => v.ativo).map((v) => [v.id, v])
        );
        const itens = [];
        const existentes = new Set();

        function registrar(veiculoId, tipo, dados) {
            const veiculo = ativos.get(veiculoId);

            if (!veiculo) {
                return;
            }

            existentes.add(`${veiculoId}|${tipo}`);
            itens.push({
                veiculo,
                tipo,
                status: dados.status_validade,
                dias: dados.dias_para_vencer,
                validade: dados.data_validade
            });
        }

        documentos.forEach((d) => registrar(d.veiculo_id, d.tipo, d));
        vistorias.forEach((s) => registrar(s.veiculo_id, 'VISTORIA', s));

        ativos.forEach((veiculo) => {
            TIPOS.forEach((tipo) => {
                if (!existentes.has(`${veiculo.id}|${tipo}`)) {
                    itens.push({ veiculo, tipo, status: 'SEM_CADASTRO' });
                }
            });
        });

        return { itens, totalVeiculos: ativos.size };
    }

    function ordenar(a, b) {
        if (ORDEM[a.status] !== ORDEM[b.status]) {
            return ORDEM[a.status] - ORDEM[b.status];
        }

        if (a.status !== 'SEM_CADASTRO' && a.dias !== b.dias) {
            return a.dias - b.dias;
        }

        return a.veiculo.placa.localeCompare(b.veiculo.placa) ||
            TIPOS.indexOf(a.tipo) - TIPOS.indexOf(b.tipo);
    }

       function linhaItem(item) {
        let selo;
        let detalhe;

        if (item.status === 'SEM_CADASTRO') {
            selo = '<span class="selo selo-pendente">Sem cadastro</span>';

            const destino = item.tipo === 'VISTORIA'
                ? `/vistorias.html?novo=1&veiculo_id=${encodeURIComponent(item.veiculo.id)}`
                : '/documentos.html?novo=1' +
                  `&veiculo_id=${encodeURIComponent(item.veiculo.id)}` +
                  `&tipo=${encodeURIComponent(item.tipo)}`;

            detalhe = `<a href="${destino}">${item.tipo === 'VISTORIA' ? 'Registrar vistoria' : 'Cadastrar documento'}</a>`;
        } else {
            const classe = item.status === 'VENCIDO' ? 'selo-vencido' : 'selo-alerta';

            selo = `<span class="selo ${classe}">${escapar(descreverValidade(item.dias))}</span>`;
            detalhe = escapar(`Validade ${formatarData(item.validade)}`);
        }

        return `
            <li>
                <span class="placa-mini">${escapar(item.veiculo.placa)}</span>
                <div>
                    <div class="item-titulo">${escapar(NOMES_ITEM[item.tipo] || item.tipo)}</div>
                    <div class="item-sub">${escapar(item.veiculo.transportadora_nome)}</div>
                </div>
                <div class="item-situacao">${selo}<small>${detalhe}</small></div>
            </li>`;
    }

    function desenhar(veiculos, transportadoras, documentos, vistorias) {
        const { itens, totalVeiculos } = montarItens(veiculos, documentos, vistorias);
        const contagem = { VENCIDO: 0, A_VENCER: 0, EM_DIA: 0, SEM_CADASTRO: 0 };

        itens.forEach((item) => { contagem[item.status] += 1; });

        el('n-vencido').textContent = contagem.VENCIDO;
        el('n-alerta').textContent = contagem.A_VENCER;
        el('n-ok').textContent = contagem.EM_DIA;
        el('n-pendente').textContent = contagem.SEM_CADASTRO;

        const barra = el('barra');

        el('barra-vencido').style.flexGrow = contagem.VENCIDO;
        el('barra-alerta').style.flexGrow = contagem.A_VENCER;
        el('barra-ok').style.flexGrow = contagem.EM_DIA;
        el('barra-pendente').style.flexGrow = contagem.SEM_CADASTRO;
        barra.setAttribute(
            'aria-label',
            `${contagem.VENCIDO} vencidos, ${contagem.A_VENCER} a vencer, ` +
            `${contagem.EM_DIA} em dia, ${contagem.SEM_CADASTRO} sem cadastro`
        );
        barra.classList.toggle('d-none', itens.length === 0);

        const totalTransportadoras = transportadoras.filter((t) => t.ativo).length;

        el('resumo-frota').textContent =
            `${plural(totalTransportadoras, 'transportadora ativa', 'transportadoras ativas')} ` +
            `e ${plural(totalVeiculos, 'veículo ativo', 'veículos ativos')}`;

        const atencao = itens.filter((i) => i.status !== 'EM_DIA').sort(ordenar);
        const lista = el('lista-atencao');
        const vazio = el('vazio-atencao');
        const nota = el('nota-atencao');

        el('resumo-atencao').textContent = atencao.length > 0
            ? plural(atencao.length, 'item', 'itens')
            : '';

        lista.innerHTML = atencao.slice(0, LIMITE_LISTA).map(linhaItem).join('');

        if (totalVeiculos === 0) {
            vazio.textContent = 'Nenhum veículo ativo cadastrado ainda.';
            vazio.classList.remove('d-none');
        } else if (atencao.length === 0) {
            vazio.textContent = 'Tudo em dia. Nenhum item vencido, perto de vencer ou sem cadastro.';
            vazio.classList.remove('d-none');
        } else {
            vazio.classList.add('d-none');
        }

        if (atencao.length > LIMITE_LISTA) {
            nota.textContent = `Mostrando os ${LIMITE_LISTA} mais urgentes de ${atencao.length}.`;
            nota.classList.remove('d-none');
        } else {
            nota.classList.add('d-none');
        }
    }

    async function carregar() {
        el('erro-painel').classList.add('d-none');
        el('tentar-novamente').classList.add('d-none');

        try {
            const [veiculos, transportadoras, documentos, vistorias] = await Promise.all([
                api('/api/admin/veiculos'),
                api('/api/admin/transportadoras'),
                api('/api/admin/documentos'),
                api('/api/admin/vistorias')
            ]);

            desenhar(veiculos, transportadoras, documentos, vistorias);

        } catch (erro) {
            el('erro-painel').textContent = erro.message;
            el('erro-painel').classList.remove('d-none');
            el('tentar-novamente').classList.remove('d-none');
            el('resumo-frota').textContent = '';
            el('vazio-atencao').textContent = 'Não foi possível carregar os dados.';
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