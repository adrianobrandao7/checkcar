(function () {
    const el = (id) => document.getElementById(id);

    const LIMITE = 20;

    let registros = [];        // veículos da página atual
    let transportadoras = [];  // todas (para o filtro e o formulário)
    let pagina = 1;
    let total = 0;
    let requisicao = 0;
    let editandoId = null;
    let alvoStatus = null;
    let alvoExclusao = null;
    let temporizadorBusca = null;
    let temporizadorAviso = null;

    const modalForm = new bootstrap.Modal(el('modal-veiculo'));
    const modalStatus = new bootstrap.Modal(el('modal-status'));
    const modalExcluir = new bootstrap.Modal(el('modal-excluir'));

    // Quando vem de Transportadoras, a lista já abre filtrada
    const filtroParam = new URLSearchParams(window.location.search).get('transportadora_id') || '';
    const filtroInicial = /^\d+$/.test(filtroParam) ? filtroParam : '';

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

    // ----- Lista -----

    function linha(v) {
        const passageiros = `${v.qtd_passageiros} ${Number(v.qtd_passageiros) === 1 ? 'passageiro' : 'passageiros'}`;

        const arce = v.numero_arce
            ? `<div class="item-sub">ARCE ${escapar(v.numero_arce)}</div>`
            : '';

        const selo = v.ativo
            ? '<span class="selo selo-ok">Ativo</span>'
            : '<span class="selo selo-pendente">Inativo</span>';

        return `
            <li class="${v.ativo ? '' : 'inativo'}">
                <div class="c-nome">
                    <span class="placa-mini">${escapar(v.placa)}</span>
                    <div class="item-sub mt-1">${escapar(v.transportadora_nome)}</div>
                </div>
                <div class="c-contato">
                    <div class="contato">RENAVAM ${escapar(v.renavam)}</div>
                    ${arce}
                </div>
                <div class="c-veiculos">${escapar(passageiros)}</div>
                <div class="c-status">${selo}</div>
                <div class="c-acoes">
                    <button type="button" class="btn btn-outline-secondary btn-sm"
                        data-acao="editar" data-id="${escapar(v.id)}">Editar</button>
                    <button type="button" class="btn btn-outline-secondary btn-sm"
                        data-acao="status" data-id="${escapar(v.id)}">
                        ${v.ativo ? 'Desativar' : 'Reativar'}
                    </button>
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

        let dados;

        try {
            dados = await api(`/api/admin/veiculos/busca?${consulta}`);
        } catch (erro) {
            if (minha !== requisicao) {
                return;
            }

            el('lista').innerHTML = '';
            el('paginacao').classList.add('d-none');
            el('vazio').textContent = 'Não foi possível carregar os veículos.';
            el('vazio').classList.remove('d-none');
            avisarPagina(erro.message, 'danger');
            return;
        }

        // Uma resposta antiga não pode sobrescrever a mais recente
        if (minha !== requisicao) {
            return;
        }

        // A página deixou de existir (por exemplo, depois de excluir ou filtrar)
        if (dados.veiculos.length === 0 && pagina > 1) {
            pagina = 1;
            carregar();
            return;
        }

        registros = dados.veiculos;
        total = dados.total;

        el('contagem').textContent = total === 0
            ? ''
            : `${total} veículo${total === 1 ? '' : 's'}`;

        el('lista').innerHTML = registros.map(linha).join('');

        const vazio = el('vazio');

        if (registros.length === 0) {
            vazio.textContent = filtrosAtivos()
                ? 'Nenhum veículo encontrado com esses filtros.'
                : 'Nenhum veículo cadastrado ainda. Use "Novo veículo" para começar.';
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

    async function carregarTransportadoras() {
        try {
            transportadoras = await api('/api/admin/transportadoras');
        } catch (erro) {
            transportadoras = [];
            avisarPagina(erro.message, 'danger');
        }

        el('filtro-transportadora').innerHTML =
            '<option value="">Todas as transportadoras</option>' +
            transportadoras.map((t) =>
                `<option value="${escapar(t.id)}">${escapar(t.nome)}${t.ativo ? '' : ' (inativa)'}</option>`
            ).join('');

        el('filtro-transportadora').value = filtroInicial;
    }

    // ----- Cadastro e edição -----

    // Só transportadoras ativas; ao editar, mantém a atual mesmo que esteja inativa
    function montarSelecaoTransportadora(selecionada) {
        const opcoes = transportadoras.filter((t) => t.ativo || t.id === selecionada);

        el('campo-transportadora').innerHTML =
            '<option value="">Selecione...</option>' +
            opcoes.map((t) =>
                `<option value="${escapar(t.id)}">${escapar(t.nome)}${t.ativo ? '' : ' (inativa)'}</option>`
            ).join('');

        el('campo-transportadora').value = selecionada || '';

        return opcoes.length;
    }

    function abrirFormulario(v) {
        editandoId = v ? v.id : null;

        const preselecao = v ? v.transportadora_id : el('filtro-transportadora').value;
        const totalOpcoes = montarSelecaoTransportadora(preselecao);

        el('modal-titulo').textContent = v ? 'Editar veículo' : 'Novo veículo';
        el('campo-placa').value = v ? v.placa : '';
        el('campo-renavam').value = v ? v.renavam : '';
        el('campo-passageiros').value = v ? v.qtd_passageiros : '';
        el('campo-arce').value = v && v.numero_arce ? v.numero_arce : '';

        avisoForm(totalOpcoes === 0
            ? 'Cadastre uma transportadora ativa antes de cadastrar veículos.'
            : '');

        modalForm.show();
    }

    function salvando(sim) {
        el('botao-salvar').disabled = sim;
        el('botao-salvar').textContent = sim ? 'Salvando...' : 'Salvar';
    }

    el('form-veiculo').addEventListener('submit', async (evento) => {
        evento.preventDefault();
        avisoForm('');

        const passageiros = el('campo-passageiros').value;

        const dados = {
            transportadora_id: el('campo-transportadora').value,
            placa: el('campo-placa').value,
            renavam: el('campo-renavam').value,
            qtd_passageiros: passageiros === '' ? '' : Number(passageiros),
            numero_arce: el('campo-arce').value.trim()
        };

        if (!dados.transportadora_id || !dados.placa || !dados.renavam || dados.qtd_passageiros === '') {
            avisoForm('Preencha transportadora, placa, RENAVAM e passageiros.');
            return;
        }

        salvando(true);

        let resposta;

        try {
            resposta = await api(
                editandoId ? `/api/admin/veiculos/${editandoId}` : '/api/admin/veiculos',
                { method: editandoId ? 'PUT' : 'POST', body: dados }
            );
        } catch (erro) {
            avisoForm(erro.message);
            return;
        } finally {
            salvando(false);
        }

        modalForm.hide();
        avisarPagina(resposta.mensagem, 'success');
        carregar();
    });

    // Placa em maiúsculas e sem hífen; RENAVAM só números
    el('campo-placa').addEventListener('input', (evento) => {
        evento.target.value = evento.target.value
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, '')
            .slice(0, 7);
    });

    el('campo-renavam').addEventListener('input', (evento) => {
        evento.target.value = apenasDigitos(evento.target.value).slice(0, 11);
    });

    el('modal-veiculo').addEventListener('shown.bs.modal', () => {
        const primeiro = el('campo-transportadora').value ? 'campo-placa' : 'campo-transportadora';

        el(primeiro).focus();
    });

    // ----- Ativar e desativar -----

    function pedirStatus(id) {
        const v = registros.find((item) => item.id === id);

        if (!v) {
            return;
        }

        alvoStatus = { id, ativar: !v.ativo };

        el('status-titulo').textContent = alvoStatus.ativar
            ? 'Reativar veículo'
            : 'Desativar veículo';

        el('status-texto').textContent = alvoStatus.ativar
            ? `O veículo ${v.placa} volta a aparecer no painel e nos alertas.`
            : `O veículo ${v.placa} deixa de aparecer no painel e nos alertas. Os documentos e as vistorias continuam guardados, e você pode reativá-lo quando quiser.`;

        const botao = el('status-confirmar');

        botao.textContent = alvoStatus.ativar ? 'Reativar' : 'Desativar';
        botao.className = `btn ${alvoStatus.ativar ? 'btn-primary' : 'btn-danger'}`;
        botao.disabled = false;

        el('aviso-status').classList.add('d-none');
        modalStatus.show();
    }

    el('status-confirmar').addEventListener('click', async () => {
        if (!alvoStatus) {
            return;
        }

        const botao = el('status-confirmar');
        let resposta;

        botao.disabled = true;

        try {
            resposta = await api(
                `/api/admin/veiculos/${alvoStatus.id}/status`,
                { method: 'PATCH', body: { ativo: alvoStatus.ativar } }
            );
        } catch (erro) {
            el('aviso-status').textContent = erro.message;
            el('aviso-status').classList.remove('d-none');
            botao.disabled = false;
            return;
        }

        modalStatus.hide();
        avisarPagina(resposta.mensagem, 'success');
        carregar();

        if (window.atualizarContadorAlertas) {
            window.atualizarContadorAlertas();
        }
    });

    // ----- Excluir -----

    async function pedirExclusao(id) {
        const v = registros.find((item) => item.id === id);

        if (!v) {
            return;
        }

        alvoExclusao = { id, placa: v.placa };

        el('excluir-placa').textContent = v.placa;
        el('excluir-confirmacao').value = '';
        el('excluir-confirmar').disabled = true;
        el('excluir-confirmar').textContent = 'Excluir definitivamente';
        el('aviso-excluir').classList.add('d-none');
        el('excluir-resumo').textContent = 'Conferindo o que será apagado...';
        modalExcluir.show();

        const plural = (n, singular, pluralTexto) => `${n} ${n === 1 ? singular : pluralTexto}`;

        try {
            const [documentos, vistorias] = await Promise.all([
                api(`/api/admin/documentos?veiculo_id=${id}&historico=true`),
                api(`/api/admin/vistorias?veiculo_id=${id}&historico=true`)
            ]);

            // Ignora se a janela já foi fechada ou aberta para outro veículo
            if (!alvoExclusao || alvoExclusao.id !== id) {
                return;
            }

            el('excluir-resumo').textContent =
                `Serão apagados o veículo ${v.placa}, ` +
                `${plural(documentos.length, 'documento', 'documentos')} (com os PDFs), ` +
                `${plural(vistorias.length, 'vistoria', 'vistorias')} e todos os alertas dele. ` +
                'Se você só quer tirá-lo de circulação, use Desativar, que mantém tudo guardado.';

        } catch (erro) {
            if (alvoExclusao && alvoExclusao.id === id) {
                el('excluir-resumo').textContent =
                    `Serão apagados o veículo ${v.placa} e tudo que está ligado a ele: ` +
                    'documentos, PDFs, vistorias e alertas.';
            }
        }
    }

    // O botão só libera quando a placa digitada confere
    el('excluir-confirmacao').addEventListener('input', (evento) => {
        evento.target.value = evento.target.value
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, '')
            .slice(0, 7);

        el('excluir-confirmar').disabled =
            !alvoExclusao || evento.target.value !== alvoExclusao.placa;
    });

    el('excluir-confirmar').addEventListener('click', async () => {
        if (!alvoExclusao) {
            return;
        }

        const botao = el('excluir-confirmar');
        let resposta;

        botao.disabled = true;
        botao.textContent = 'Excluindo...';

        try {
            resposta = await api(
                `/api/admin/veiculos/${alvoExclusao.id}`,
                { method: 'DELETE' }
            );
        } catch (erro) {
            el('aviso-excluir').textContent = erro.message;
            el('aviso-excluir').classList.remove('d-none');
            botao.textContent = 'Excluir definitivamente';
            botao.disabled = false;
            return;
        }

        alvoExclusao = null;
        modalExcluir.hide();
        avisarPagina(resposta.mensagem, 'success');
        carregar();

        if (window.atualizarContadorAlertas) {
            window.atualizarContadorAlertas();
        }
    });

    el('modal-excluir').addEventListener('shown.bs.modal', () => {
        el('excluir-confirmacao').focus();
    });

    el('modal-excluir').addEventListener('hidden.bs.modal', () => {
        alvoExclusao = null;
    });

    // ----- Eventos da página -----

    el('botao-novo').addEventListener('click', () => abrirFormulario(null));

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

    el('lista').addEventListener('click', (evento) => {
        const botao = evento.target.closest('button[data-acao]');

        if (!botao) {
            return;
        }

        const id = botao.dataset.id;

        if (botao.dataset.acao === 'editar') {
            abrirFormulario(registros.find((v) => v.id === id));
        } else if (botao.dataset.acao === 'excluir') {
            pedirExclusao(id);
        } else {
            pedirStatus(id);
        }
    });

    window.sessaoPronta
        .then(async (usuario) => {
            if (usuario && usuario.perfil === 'ADMIN_SUPER') {
                await carregarTransportadoras();
                carregar();
            }
        })
        .catch(() => {});
})();