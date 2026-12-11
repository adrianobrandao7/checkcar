(function () {
    const el = (id) => document.getElementById(id);

    const LIMITE = 20;

    const COLUNAS = ['CRLV', 'LAUDO_TECNICO', 'LICENCA_VIAGEM', 'APOLICE', 'VISTORIA'];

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

    // ----- Filtros -----

    function montarConsulta(comPaginacao) {
        const consulta = new URLSearchParams();

        if (comPaginacao) {
            consulta.set('pagina', String(pagina));
            consulta.set('limite', String(LIMITE));
        }

        const busca = el('busca').value.trim();

        if (busca) {
            consulta.set('busca', busca);
        }

        ['transportadora', 'tipo', 'situacao'].forEach((nome) => {
            const valor = el(`filtro-${nome}`).value;

            if (valor) {
                consulta.set(nome === 'transportadora' ? 'transportadora_id' : nome, valor);
            }
        });

        return consulta;
    }

    function filtrosAtivos() {
        return montarConsulta(false).toString() !== '';
    }

    // ----- Tabela -----

    function celula(item) {
        const dados = item || { status: 'SEM_CADASTRO' };
        let classe;
        let estado;

        if (dados.status === 'VENCIDO') {
            classe = 'cel-vencido';
            estado = descreverValidade(dados.dias_para_vencer);
        } else if (dados.status === 'A_VENCER') {
            classe = 'cel-alerta';
            estado = descreverValidade(dados.dias_para_vencer);
        } else if (dados.status === 'EM_DIA') {
            classe = 'cel-ok';
            estado = 'Em dia';
        } else {
            classe = 'cel-pendente';
            estado = 'Sem cadastro';
        }

        const data = dados.data_validade ? formatarData(dados.data_validade) : '-';

        return `<td class="cel ${classe}">` +
            `<span class="cel-data">${escapar(data)}</span>` +
            `<span class="cel-estado">${escapar(estado)}</span></td>`;
    }

    function linha(v) {
        const passageiros = `${v.qtd_passageiros} ${Number(v.qtd_passageiros) === 1 ? 'passageiro' : 'passageiros'}`;
        const celulas = COLUNAS.map((tipo) => celula(v.itens[tipo])).join('');

        return `
            <tr>
                <th scope="row">
                    <span class="placa-mini">${escapar(v.placa)}</span>
                    <div class="item-sub mt-1">${escapar(v.transportadora_nome)}</div>
                    <div class="item-sub">${escapar(passageiros)}</div>
                </th>
                ${celulas}
            </tr>`;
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
        let dados;

        try {
            dados = await api(`/api/relatorio?${montarConsulta(true)}`);
        } catch (erro) {
            if (minha !== requisicao) {
                return;
            }

            el('corpo').innerHTML = '';
            el('paginacao').classList.add('d-none');
            el('vazio').textContent = 'Não foi possível carregar o relatório.';
            el('vazio').classList.remove('d-none');
            avisarPagina(erro.message, 'danger');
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

        el('n-vencido').textContent = dados.resumo.vencidos;
        el('n-alerta').textContent = dados.resumo.a_vencer;
        el('n-ok').textContent = dados.resumo.em_dia;
        el('n-pendente').textContent = dados.resumo.sem_cadastro;

        el('resumo-total').textContent = `${total} veículo${total === 1 ? '' : 's'}`;
        el('contagem').textContent = total === 0
            ? ''
            : `${total} veículo${total === 1 ? '' : 's'}`;

        el('corpo').innerHTML = dados.veiculos.map(linha).join('');

        const vazio = el('vazio');

        if (dados.veiculos.length === 0) {
            vazio.textContent = filtrosAtivos()
                ? 'Nenhum veículo encontrado com esses filtros.'
                : 'Nenhum veículo ativo cadastrado ainda.';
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

    // ----- PDF -----

    async function baixarPdf() {
        const botao = el('botao-pdf');
        const rotulo = botao.innerHTML;

        botao.disabled = true;
        botao.textContent = 'Gerando PDF...';

        try {
            const resposta = await fetch(`/api/relatorio/pdf?${montarConsulta(false)}`, {
                credentials: 'same-origin'
            });

            if (resposta.status === 401) {
                window.location.href = '/login.html';
                return;
            }

            if (!resposta.ok) {
                let mensagem = 'Não foi possível gerar o PDF.';

                try {
                    mensagem = (await resposta.json()).mensagem || mensagem;
                } catch (erro) {
                    // Resposta sem JSON: mantém a mensagem padrão
                }

                throw new Error(mensagem);
            }

            const cabecalho = resposta.headers.get('Content-Disposition') || '';
            const nome = (cabecalho.match(/filename="([^"]+)"/) || [])[1] || 'relatorio.pdf';
            const url = URL.createObjectURL(await resposta.blob());
            const link = document.createElement('a');

            link.href = url;
            link.download = nome;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 10000);

            avisarPagina('PDF gerado com os filtros atuais.', 'success');

        } catch (erro) {
            avisarPagina(erro.message, 'danger');

        } finally {
            botao.disabled = false;
            botao.innerHTML = rotulo;
        }
    }

    // ----- Eventos -----

    el('busca').addEventListener('input', () => {
        clearTimeout(temporizadorBusca);
        temporizadorBusca = setTimeout(recomecar, 300);
    });

    ['filtro-transportadora', 'filtro-tipo', 'filtro-situacao'].forEach((id) => {
        el(id).addEventListener('change', recomecar);
    });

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

    el('botao-pdf').addEventListener('click', baixarPdf);

    // Opções do filtro de item
    el('filtro-tipo').insertAdjacentHTML(
        'beforeend',
        COLUNAS.map((tipo) => `<option value="${tipo}">${escapar(NOMES_ITEM[tipo])}</option>`).join('')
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
            // Sem o filtro o relatório continua funcionando
        }
    }

    window.sessaoPronta
        .then(async (usuario) => {
            if (!usuario) {
                return;
            }

            // A transportadora só enxerga a própria empresa: sem o filtro de empresa
            if (usuario.perfil === 'ADMIN_SUPER') {
                await montarFiltroTransportadoras();
            } else {
                el('grupo-transportadora').classList.add('d-none');
            }

            carregar();
        })
        .catch(() => {});
})();