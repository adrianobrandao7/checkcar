(function () {
    const el = (id) => document.getElementById(id);

    const LIMITE = 20;

    // Prazo usado para sugerir a validade (altere aqui se a sua vistoria for diferente)
    const PRAZO_SUGERIDO_MESES = 12;

    let pagina = 1;
    let total = 0;
    let requisicao = 0;
    let temporizadorBusca = null;
    let temporizadorAviso = null;

    let registros = [];          // vistorias da página atual
    let veiculoEscolhido = null; // { id, placa, transportadora_nome }
    let vigenteDoVeiculo = null;
    let editandoId = null;
    let validadeEditada = false;
    let alvoExclusao = null;
    let buscaVeiculoReq = 0;
    let temporizadorVeiculo = null;
    let candidatos = new Map();

    const modalForm = new bootstrap.Modal(el('modal-vistoria'));
    const modalExcluir = new bootstrap.Modal(el('modal-excluir'));

    // Parâmetros vindos de outras telas (Painel, Alertas, tela do veículo)
    const params = new URLSearchParams(window.location.search);
    let abrirNovo = params.get('novo') === '1';
    const veiculoParam = params.get('veiculo_id') || '';

    el('busca').value = (params.get('busca') || '').slice(0, 60);
    el('mostrar-historico').checked = params.get('historico') === '1';

    el('ajuda-validade').textContent =
        `Ao informar a data da vistoria, a validade é sugerida para ${PRAZO_SUGERIDO_MESES} meses depois. Você pode alterar.`;

    // ----- Datas -----

    // '2026-01-31' + 1 mês vira '2026-02-28' (sem estourar para o mês seguinte)
    function adicionarMeses(iso, meses) {
        const [ano, mes, dia] = iso.split('-').map(Number);
        const data = new Date(Date.UTC(ano, mes - 1 + meses, dia));

        if (data.getUTCDate() !== dia) {
            data.setUTCDate(0);
        }

        return data.toISOString().slice(0, 10);
    }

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

    function avisoForm(texto) {
        const caixa = el('aviso-form');

        caixa.textContent = texto || '';
        caixa.classList.toggle('d-none', !texto);
    }

    function atualizarContadorMenu() {
        if (window.atualizarContadorAlertas) {
            window.atualizarContadorAlertas();
        }
    }

    // ----- Lista -----

    function selo(v) {
        if (v.situacao === 'SUBSTITUIDO') {
            return '<span class="selo selo-pendente">Substituída</span>';
        }

        if (v.status_validade === 'VENCIDO') {
            return `<span class="selo selo-vencido">${escapar(descreverValidade(v.dias_para_vencer))}</span>`;
        }

        if (v.status_validade === 'A_VENCER') {
            return `<span class="selo selo-alerta">${escapar(descreverValidade(v.dias_para_vencer))}</span>`;
        }

        return '<span class="selo selo-ok">Em dia</span>';
    }

    function linha(v) {
        const vigente = v.situacao === 'VIGENTE';

        return `
            <li class="${vigente ? '' : 'historico'}">
                <div class="d-ident">
                    <span class="placa-mini">${escapar(v.placa)}</span>
                    <div class="item-sub mt-1">${escapar(v.transportadora_nome)}</div>
                </div>
                <div class="d-doc">
                    <div class="item-titulo">Vistoria</div>
                    <div class="item-sub">Realizada em ${escapar(formatarData(v.data_vistoria))}</div>
                </div>
                <div class="d-situacao item-situacao">
                    ${selo(v)}
                    <small>Validade ${escapar(formatarData(v.data_validade))}</small>
                </div>
                <div class="d-acoes">
                    ${vigente
                        ? `<button type="button" class="btn btn-primary btn-sm"
                            data-acao="renovar" data-id="${escapar(v.id)}">Renovar</button>`
                        : ''}
                    <button type="button" class="btn btn-outline-secondary btn-sm"
                        data-acao="editar" data-id="${escapar(v.id)}">Editar</button>
                    <button type="button" class="btn btn-outline-danger btn-sm"
                        data-acao="excluir" data-id="${escapar(v.id)}">Excluir</button>
                </div>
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

        if (el('mostrar-historico').checked) {
            consulta.set('historico', 'true');
        }

        let dados;

        try {
            dados = await api(`/api/admin/vistorias/busca?${consulta}`);
        } catch (erro) {
            if (minha !== requisicao) {
                return;
            }

            el('lista').innerHTML = '';
            el('paginacao').classList.add('d-none');
            el('vazio').textContent = 'Não foi possível carregar as vistorias.';
            el('vazio').classList.remove('d-none');
            avisarPagina(erro.message, 'danger');
            return;
        }

        // Uma resposta antiga não pode sobrescrever a mais recente
        if (minha !== requisicao) {
            return;
        }

        // A página deixou de existir (por exemplo, depois de excluir ou filtrar)
        if (dados.vistorias.length === 0 && pagina > 1) {
            pagina = 1;
            carregar();
            return;
        }

        registros = dados.vistorias;
        total = dados.total;

        el('contagem').textContent = total === 0
            ? ''
            : `${total} vistoria${total === 1 ? '' : 's'}`;

        el('lista').innerHTML = registros.map(linha).join('');

        const vazio = el('vazio');

        if (registros.length === 0) {
            vazio.textContent = filtrosAtivos() || el('mostrar-historico').checked
                ? 'Nenhuma vistoria encontrada com esses filtros.'
                : 'Nenhuma vistoria cadastrada ainda. Use "Nova vistoria" para registrar a primeira.';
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

    // ----- Escolha do veículo no formulário -----

    function mostrarBuscaVeiculo() {
        veiculoEscolhido = null;
        vigenteDoVeiculo = null;

        el('grupo-busca-veiculo').classList.remove('d-none');
        el('grupo-veiculo-escolhido').classList.add('d-none');
        el('busca-veiculo').value = '';
        el('resultados-veiculo').classList.add('d-none');
        el('resultados-veiculo').innerHTML = '';

        atualizarDica();
    }

    function atualizarDica() {
        const dica = el('dica-substituicao');

        if (editandoId) {
            dica.classList.add('d-none');
            return;
        }

        el('modal-titulo').textContent = vigenteDoVeiculo ? 'Renovar vistoria' : 'Nova vistoria';

        if (!vigenteDoVeiculo) {
            dica.classList.add('d-none');
            return;
        }

        dica.textContent =
            `Este veículo já tem uma vistoria vigente, com validade em ${formatarData(vigenteDoVeiculo.data_validade)}. ` +
            'Este registro a substitui, e a anterior fica guardada no histórico.';
        dica.classList.remove('d-none');
    }

    async function escolherVeiculo(veiculo, travado) {
        veiculoEscolhido = veiculo;
        vigenteDoVeiculo = null;

        el('grupo-busca-veiculo').classList.add('d-none');
        el('grupo-veiculo-escolhido').classList.remove('d-none');
        el('escolhido-placa').textContent = veiculo.placa;
        el('escolhido-empresa').textContent = veiculo.transportadora_nome;
        el('trocar-veiculo').classList.toggle('d-none', Boolean(travado));

        if (editandoId) {
            return;
        }

        atualizarDica();

        const id = veiculo.id;

        try {
            const vigentes = await api(`/api/admin/vistorias?veiculo_id=${encodeURIComponent(id)}`);

            // Ignora se você já trocou de veículo
            if (!veiculoEscolhido || veiculoEscolhido.id !== id) {
                return;
            }

            vigenteDoVeiculo = vigentes[0] || null;
        } catch (erro) {
            vigenteDoVeiculo = null;
        }

        atualizarDica();
        el('campo-vistoria').focus();
    }

    async function pesquisarVeiculos() {
        const termo = el('busca-veiculo').value.trim();
        const caixa = el('resultados-veiculo');
        const minha = ++buscaVeiculoReq;

        if (termo.length < 2) {
            caixa.classList.add('d-none');
            caixa.innerHTML = '';
            return;
        }

        let dados;

        try {
            dados = await api(`/api/admin/documentos/resumo?busca=${encodeURIComponent(termo)}&limite=6`);
        } catch (erro) {
            if (minha === buscaVeiculoReq) {
                caixa.innerHTML = '<div class="list-group-item text-danger">Não foi possível buscar os veículos.</div>';
                caixa.classList.remove('d-none');
            }
            return;
        }

        if (minha !== buscaVeiculoReq) {
            return;
        }

        candidatos = new Map(dados.veiculos.map((v) => [
            v.id,
            { id: v.id, placa: v.placa, transportadora_nome: v.transportadora_nome }
        ]));

        caixa.innerHTML = dados.veiculos.length === 0
            ? '<div class="list-group-item text-secondary">Nenhum veículo ativo encontrado.</div>'
            : dados.veiculos.map((v) => `
                <button type="button" class="list-group-item list-group-item-action"
                    data-id="${escapar(v.id)}">
                    <strong>${escapar(v.placa)}</strong>
                    <span class="text-secondary ms-2">${escapar(v.transportadora_nome)}</span>
                </button>`).join('');

        caixa.classList.remove('d-none');
    }

    el('busca-veiculo').addEventListener('input', () => {
        clearTimeout(temporizadorVeiculo);
        temporizadorVeiculo = setTimeout(pesquisarVeiculos, 250);
    });

    el('resultados-veiculo').addEventListener('click', (evento) => {
        const botao = evento.target.closest('button[data-id]');

        if (botao && candidatos.has(botao.dataset.id)) {
            escolherVeiculo(candidatos.get(botao.dataset.id), false);
        }
    });

    el('trocar-veiculo').addEventListener('click', () => {
        mostrarBuscaVeiculo();
        el('busca-veiculo').focus();
    });

    // ----- Formulário -----

    // veiculo: veículo já conhecido (renovar, editar ou atalho); registro: vistoria em edição
    function abrirFormulario(veiculo, registro) {
        el('form-vistoria').reset();
        validadeEditada = false;
        editandoId = registro ? registro.id : null;
        vigenteDoVeiculo = null;
        avisoForm('');

        if (registro) {
            el('modal-titulo').textContent = 'Editar vistoria';
            el('campo-vistoria').value = registro.data_vistoria;
            el('campo-validade').value = registro.data_validade;
            validadeEditada = true; // não sobrescrever a validade ao mexer na data
            el('dica-substituicao').classList.add('d-none');
            escolherVeiculo(veiculo, true);
        } else if (veiculo) {
            escolherVeiculo(veiculo, false);
        } else {
            mostrarBuscaVeiculo();
        }

        modalForm.show();
    }

    function salvando(sim) {
        el('botao-salvar').disabled = sim;
        el('botao-salvar').textContent = sim ? 'Salvando...' : 'Salvar vistoria';
    }

    el('form-vistoria').addEventListener('submit', async (evento) => {
        evento.preventDefault();
        avisoForm('');

        const dataVistoria = el('campo-vistoria').value;
        const validade = el('campo-validade').value;

        if (!veiculoEscolhido) {
            avisoForm('Escolha o veículo.');
            return;
        }

        if (!dataVistoria || !validade) {
            avisoForm('Preencha a data da vistoria e a validade.');
            return;
        }

        if (validade < dataVistoria) {
            avisoForm('A validade não pode ser anterior à data da vistoria.');
            return;
        }

        const substitui = !editandoId && vigenteDoVeiculo !== null;

        salvando(true);

        let resposta;

        try {
            resposta = editandoId
                ? await api(`/api/admin/vistorias/${editandoId}`, {
                    method: 'PUT',
                    body: { data_vistoria: dataVistoria, data_validade: validade }
                })
                : await api('/api/admin/vistorias', {
                    method: 'POST',
                    body: {
                        veiculo_id: veiculoEscolhido.id,
                        data_vistoria: dataVistoria,
                        data_validade: validade
                    }
                });
        } catch (erro) {
            avisoForm(erro.message);
            return;
        } finally {
            salvando(false);
        }

        modalForm.hide();
        avisarPagina(
            substitui
                ? 'Vistoria renovada. A anterior foi para o histórico.'
                : resposta.mensagem,
            'success'
        );
        carregar();
        atualizarContadorMenu();
    });

    // Sugere a validade enquanto você não a alterar manualmente
    el('campo-vistoria').addEventListener('input', (evento) => {
        if (!validadeEditada && evento.target.value) {
            el('campo-validade').value = adicionarMeses(evento.target.value, PRAZO_SUGERIDO_MESES);
        }
    });

    el('campo-validade').addEventListener('input', () => {
        validadeEditada = true;
    });

    el('modal-vistoria').addEventListener('shown.bs.modal', () => {
        if (!veiculoEscolhido) {
            el('busca-veiculo').focus();
        } else {
            el('campo-vistoria').focus();
        }
    });

    // ----- Excluir -----

    function pedirExclusao(id) {
        const v = registros.find((item) => item.id === id);

        if (!v) {
            return;
        }

        alvoExclusao = id;

        const base = `A vistoria do veículo ${v.placa}, realizada em ${formatarData(v.data_vistoria)} ` +
            `e com validade em ${formatarData(v.data_validade)}, será apagada.`;

        el('excluir-texto').textContent = v.situacao === 'VIGENTE'
            ? `${base} Se houver uma vistoria anterior, ela volta a ser a vigente.`
            : `${base} A vistoria vigente não é afetada.`;

        el('excluir-confirmar').disabled = false;
        el('excluir-confirmar').textContent = 'Excluir vistoria';
        el('aviso-excluir').classList.add('d-none');
        modalExcluir.show();
    }

    el('excluir-confirmar').addEventListener('click', async () => {
        if (!alvoExclusao) {
            return;
        }

        const botao = el('excluir-confirmar');
        let resposta;

        botao.disabled = true;
        botao.textContent = 'Excluindo...';

        try {
            resposta = await api(`/api/admin/vistorias/${alvoExclusao}`, { method: 'DELETE' });
        } catch (erro) {
            el('aviso-excluir').textContent = erro.message;
            el('aviso-excluir').classList.remove('d-none');
            botao.disabled = false;
            botao.textContent = 'Excluir vistoria';
            return;
        }

        alvoExclusao = null;
        modalExcluir.hide();
        avisarPagina(resposta.mensagem, 'success');
        carregar();
        atualizarContadorMenu();
    });

    el('modal-excluir').addEventListener('hidden.bs.modal', () => {
        alvoExclusao = null;
    });

    // ----- Eventos da página -----

    el('botao-novo').addEventListener('click', () => abrirFormulario(null, null));

    el('busca').addEventListener('input', () => {
        clearTimeout(temporizadorBusca);
        temporizadorBusca = setTimeout(recomecar, 300);
    });

    el('filtro-transportadora').addEventListener('change', recomecar);
    el('filtro-situacao').addEventListener('change', recomecar);
    el('mostrar-historico').addEventListener('change', recomecar);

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
        const botao = evento.target.closest('button[data-acao]');

        if (!botao) {
            return;
        }

        const registro = registros.find((v) => v.id === botao.dataset.id);

        if (!registro) {
            return;
        }

        const veiculo = {
            id: registro.veiculo_id,
            placa: registro.placa,
            transportadora_nome: registro.transportadora_nome
        };

        if (botao.dataset.acao === 'renovar') {
            abrirFormulario(veiculo, null);
        } else if (botao.dataset.acao === 'editar') {
            abrirFormulario(veiculo, registro);
        } else if (botao.dataset.acao === 'excluir') {
            pedirExclusao(registro.id);
        }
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

    // Atalho vindo do Painel ou dos Alertas: abre o formulário com o veículo
    async function abrirAtalho() {
        let veiculo = null;

        if (/^\d+$/.test(veiculoParam)) {
            try {
                const v = await api(`/api/admin/veiculos/${encodeURIComponent(veiculoParam)}`);

                veiculo = { id: v.id, placa: v.placa, transportadora_nome: v.transportadora_nome };
            } catch (erro) {
                veiculo = null;
            }
        }

        abrirFormulario(veiculo, null);
    }

    window.sessaoPronta
        .then(async (usuario) => {
            if (!usuario || usuario.perfil !== 'ADMIN_SUPER') {
                return;
            }

            await montarFiltroTransportadoras();
            await carregar();

            if (abrirNovo) {
                abrirNovo = false;
                window.history.replaceState(null, '', '/vistorias.html');
                abrirAtalho();
            }
        })
        .catch(() => {});
})();