(function () {
    const el = (id) => document.getElementById(id);

    const TIPOS_DOC = ['CRLV', 'LAUDO_TECNICO', 'LICENCA_VIAGEM', 'APOLICE'];

    // Deve ser igual ao limite de src/middlewares/upload.js
    const MAX_TAMANHO_MB = 10;

    let documentos = [];
    let veiculos = [];
    let mapaVeiculos = new Map();
    let temporizadorAviso = null;

    const modalForm = new bootstrap.Modal(el('modal-documento'));

    // Parâmetros vindos de outras telas (por exemplo, do Painel)
    const params = new URLSearchParams(window.location.search);
    let abrirNovo = params.get('novo') === '1';
    let filtroVeiculo = !abrirNovo && /^\d+$/.test(params.get('veiculo_id') || '')
        ? params.get('veiculo_id')
        : null;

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

    function selo(d) {
        if (d.situacao === 'SUBSTITUIDO') {
            return '<span class="selo selo-pendente">Substituído</span>';
        }

        if (d.status_validade === 'VENCIDO') {
            return `<span class="selo selo-vencido">${escapar(descreverValidade(d.dias_para_vencer))}</span>`;
        }

        if (d.status_validade === 'A_VENCER') {
            return `<span class="selo selo-alerta">${escapar(descreverValidade(d.dias_para_vencer))}</span>`;
        }

        return '<span class="selo selo-ok">Em dia</span>';
    }

    function linha(d) {
        const veiculo = mapaVeiculos.get(d.veiculo_id);
        const empresa = veiculo ? veiculo.transportadora_nome : '';
        const vigente = d.situacao === 'VIGENTE';
        const tamanho = formatarTamanho(d.arquivo_tamanho);

        return `
            <li class="${vigente ? '' : 'historico'}">
                <div class="d-ident">
                    <span class="placa-mini">${escapar(d.placa)}</span>
                    <div class="item-sub mt-1">${escapar(empresa)}</div>
                </div>
                <div class="d-doc">
                    <div class="item-titulo">${escapar(NOMES_ITEM[d.tipo] || d.tipo)}</div>
                    <div class="item-sub">
                        <span>${escapar(d.arquivo_nome)}${tamanho ? ` (${escapar(tamanho)})` : ''}</span>
                    </div>
                    <div class="item-sub">Emitido em ${escapar(formatarData(d.data_emissao))}</div>
                </div>
                <div class="d-situacao item-situacao">
                    ${selo(d)}
                    <small>Validade ${escapar(formatarData(d.data_validade))}</small>
                </div>
                <div class="d-acoes">
                    <a class="btn btn-outline-secondary btn-sm"
                        href="/api/admin/documentos/${escapar(d.id)}/arquivo?visualizar=true"
                        target="_blank" rel="noopener">Ver</a>
                    <a class="btn btn-outline-secondary btn-sm"
                        href="/api/admin/documentos/${escapar(d.id)}/arquivo" download>Baixar</a>
                    ${vigente
                        ? `<button type="button" class="btn btn-primary btn-sm"
                            data-acao="renovar" data-id="${escapar(d.id)}">Renovar</button>`
                        : ''}
                </div>
            </li>`;
    }

    function desenhar() {
        const termo = normalizar(el('busca').value.trim());
        const termoPlaca = termo.replace(/[^a-z0-9]/g, '');
        const tipo = el('filtro-tipo').value;
        const situacao = el('filtro-situacao').value;
        const historico = el('mostrar-historico').checked;

        const filtrados = documentos.filter((d) => {
            if (filtroVeiculo && d.veiculo_id !== filtroVeiculo) {
                return false;
            }

            if (!historico && d.situacao !== 'VIGENTE') {
                return false;
            }

            if (tipo && d.tipo !== tipo) {
                return false;
            }

            if (situacao && (d.situacao !== 'VIGENTE' || d.status_validade !== situacao)) {
                return false;
            }

            if (!termo) {
                return true;
            }

            const veiculo = mapaVeiculos.get(d.veiculo_id);
            const empresa = veiculo ? normalizar(veiculo.transportadora_nome) : '';

            return (termoPlaca !== '' && normalizar(d.placa).includes(termoPlaca)) ||
                empresa.includes(termo) ||
                normalizar(d.arquivo_nome).includes(termo);
        });

        const vazio = el('vazio');

        el('contagem').textContent = documentos.length === 0
            ? ''
            : `${filtrados.length} documento${filtrados.length === 1 ? '' : 's'}`;

        el('lista').innerHTML = filtrados.map(linha).join('');

        if (documentos.length === 0) {
            vazio.textContent = 'Nenhum documento cadastrado ainda. Use "Novo documento" para enviar o primeiro PDF.';
            vazio.classList.remove('d-none');
        } else if (filtrados.length === 0) {
            vazio.textContent = 'Nenhum documento encontrado com esses filtros.';
            vazio.classList.remove('d-none');
        } else {
            vazio.classList.add('d-none');
        }

        // Aviso de filtro por veículo
        const veiculoFiltrado = filtroVeiculo ? mapaVeiculos.get(filtroVeiculo) : null;

        el('filtro-veiculo').classList.toggle('d-none', !veiculoFiltrado);

        if (veiculoFiltrado) {
            el('filtro-veiculo-texto').textContent =
                `Mostrando só o veículo ${veiculoFiltrado.placa} (${veiculoFiltrado.transportadora_nome}).`;
        }
    }

    async function carregar() {
        try {
            [documentos, veiculos] = await Promise.all([
                api('/api/admin/documentos?historico=true'),
                api('/api/admin/veiculos')
            ]);

            mapaVeiculos = new Map(veiculos.map((v) => [v.id, v]));

            desenhar();

        } catch (erro) {
            el('lista').innerHTML = '';
            el('vazio').textContent = 'Não foi possível carregar os documentos.';
            el('vazio').classList.remove('d-none');
            avisarPagina(erro.message, 'danger');
        }
    }

    // ----- Envio e renovação -----

    function veiculosAtivos() {
        return veiculos
            .filter((v) => v.ativo)
            .sort((a, b) => a.placa.localeCompare(b.placa));
    }

    function montarSelecaoVeiculos(selecionado) {
        const ativos = veiculosAtivos();

        el('campo-veiculo').innerHTML =
            '<option value="">Selecione...</option>' +
            ativos.map((v) =>
                `<option value="${escapar(v.id)}">${escapar(v.placa)} (${escapar(v.transportadora_nome)})</option>`
            ).join('');

        if (selecionado && ativos.some((v) => v.id === selecionado)) {
            el('campo-veiculo').value = selecionado;
        }

        return ativos.length;
    }

    // Avisa quando o envio vai substituir um documento vigente
    function documentoVigente() {
        const veiculoId = el('campo-veiculo').value;
        const tipo = el('campo-tipo').value;

        if (!veiculoId || !tipo) {
            return null;
        }

        return documentos.find((d) =>
            d.veiculo_id === veiculoId && d.tipo === tipo && d.situacao === 'VIGENTE'
        ) || null;
    }

    function atualizarDica() {
        const vigente = documentoVigente();
        const dica = el('dica-substituicao');

        if (!vigente) {
            dica.classList.add('d-none');
            return;
        }

        dica.textContent =
            `Já existe um documento vigente deste tipo (${NOMES_ITEM[vigente.tipo]}), ` +
            `com validade em ${formatarData(vigente.data_validade)}. ` +
            'Este envio o substitui, e o anterior fica guardado no histórico.';
        dica.classList.remove('d-none');
    }

    function abrirFormulario(prefill) {
        const dados = prefill || {};
        const total = montarSelecaoVeiculos(dados.veiculo_id);

        el('form-documento').reset();
        el('campo-veiculo').value = '';
        montarSelecaoVeiculos(dados.veiculo_id);
        el('campo-tipo').value = TIPOS_DOC.includes(dados.tipo) ? dados.tipo : '';

        el('modal-titulo').textContent = documentoVigente() ? 'Renovar documento' : 'Novo documento';

        atualizarDica();
        avisoForm(total === 0 ? 'Cadastre um veículo ativo antes de enviar documentos.' : '');
        modalForm.show();
    }

    function enviando(sim) {
        el('botao-salvar').disabled = sim;
        el('botao-salvar').textContent = sim ? 'Enviando...' : 'Enviar documento';
    }

    el('form-documento').addEventListener('submit', async (evento) => {
        evento.preventDefault();
        avisoForm('');

        const veiculoId = el('campo-veiculo').value;
        const tipo = el('campo-tipo').value;
        const emissao = el('campo-emissao').value;
        const validade = el('campo-validade').value;
        const arquivo = el('campo-arquivo').files[0];

        if (!veiculoId || !tipo || !emissao || !validade) {
            avisoForm('Preencha veículo, tipo, data de emissão e data de validade.');
            return;
        }

        if (validade < emissao) {
            avisoForm('A validade não pode ser anterior à emissão.');
            return;
        }

        if (!arquivo) {
            avisoForm('Escolha o arquivo PDF.');
            return;
        }

        if (!/\.pdf$/i.test(arquivo.name)) {
            avisoForm('Envie um arquivo PDF.');
            return;
        }

        if (arquivo.size === 0) {
            avisoForm('O arquivo está vazio.');
            return;
        }

        if (arquivo.size > MAX_TAMANHO_MB * 1024 * 1024) {
            avisoForm(`Arquivo muito grande. O limite é de ${MAX_TAMANHO_MB} MB.`);
            return;
        }

        const substitui = documentoVigente() !== null;
        const corpo = new FormData();

        corpo.append('veiculo_id', veiculoId);
        corpo.append('tipo', tipo);
        corpo.append('data_emissao', emissao);
        corpo.append('data_validade', validade);
        corpo.append('arquivo', arquivo);

        enviando(true);

        let resposta;

        try {
            resposta = await api('/api/admin/documentos', { method: 'POST', body: corpo });
        } catch (erro) {
            avisoForm(erro.message);
            return;
        } finally {
            enviando(false);
        }

        modalForm.hide();
        avisarPagina(
            substitui
                ? 'Documento renovado. O anterior foi para o histórico.'
                : resposta.mensagem,
            'success'
        );
        carregar();
    });

    el('campo-veiculo').addEventListener('change', atualizarDica);
    el('campo-tipo').addEventListener('change', atualizarDica);

    el('modal-documento').addEventListener('shown.bs.modal', () => {
        const campos = ['campo-veiculo', 'campo-tipo', 'campo-emissao'];
        const primeiroVazio = campos.find((id) => !el(id).value) || 'campo-arquivo';

        el(primeiroVazio).focus();
    });

    // ----- Eventos da página -----

    el('botao-novo').addEventListener('click', () =>
        abrirFormulario({ veiculo_id: filtroVeiculo })
    );

    el('busca').addEventListener('input', desenhar);
    el('filtro-tipo').addEventListener('change', desenhar);
    el('filtro-situacao').addEventListener('change', desenhar);
    el('mostrar-historico').addEventListener('change', desenhar);

    el('limpar-filtro-veiculo').addEventListener('click', () => {
        filtroVeiculo = null;
        window.history.replaceState(null, '', '/documentos.html');
        desenhar();
    });

    el('lista').addEventListener('click', (evento) => {
        const botao = evento.target.closest('button[data-acao="renovar"]');

        if (!botao) {
            return;
        }

        const documento = documentos.find((d) => d.id === botao.dataset.id);

        if (documento) {
            abrirFormulario({ veiculo_id: documento.veiculo_id, tipo: documento.tipo });
        }
    });

    // Opções de tipo (filtro e formulário)
    el('filtro-tipo').insertAdjacentHTML(
        'beforeend',
        TIPOS_DOC.map((t) => `<option value="${t}">${escapar(NOMES_ITEM[t])}</option>`).join('')
    );

    el('campo-tipo').innerHTML =
        '<option value="">Selecione...</option>' +
        TIPOS_DOC.map((t) => `<option value="${t}">${escapar(NOMES_ITEM[t])}</option>`).join('');

    window.sessaoPronta
        .then(async (usuario) => {
            if (!usuario || usuario.perfil !== 'ADMIN_SUPER') {
                return;
            }

            await carregar();

            // Vindo do Painel: abre o formulário já preenchido
            if (abrirNovo) {
                abrirNovo = false;
                window.history.replaceState(null, '', '/documentos.html');
                abrirFormulario({
                    veiculo_id: params.get('veiculo_id'),
                    tipo: params.get('tipo')
                });
            }
        })
        .catch(() => {});
})();