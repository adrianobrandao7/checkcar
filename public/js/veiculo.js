(function () {
    const el = (id) => document.getElementById(id);

    const TIPOS_DOC = ['CRLV', 'LAUDO_TECNICO', 'LICENCA_VIAGEM', 'APOLICE'];

    // Deve ser igual ao limite de src/middlewares/upload.js
    const MAX_TAMANHO_MB = 10;

    const params = new URLSearchParams(window.location.search);
    const veiculoId = params.get('id') || '';
    let tipoDestaque = params.get('enviar');

    let veiculo = null;
    let documentos = [];
    let vistorias = [];
    let envio = null;          // { tipo, arquivo } aguardando as datas
    let tipoSeletor = null;    // tipo escolhido ao clicar num quadro
    let temporizadorAviso = null;

    const modalEnvio = new bootstrap.Modal(el('modal-envio'));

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

    // ----- Desenho da tela -----

    function selo(item) {
        if (item.status_validade === 'VENCIDO') {
            return `<span class="selo selo-vencido">${escapar(descreverValidade(item.dias_para_vencer))}</span>`;
        }

        if (item.status_validade === 'A_VENCER') {
            return `<span class="selo selo-alerta">${escapar(descreverValidade(item.dias_para_vencer))}</span>`;
        }

        return '<span class="selo selo-ok">Em dia</span>';
    }

    function linkArquivo(d, texto, visualizar) {
        const base = `/api/admin/documentos/${encodeURIComponent(d.id)}/arquivo`;

        return visualizar
            ? `<a class="btn btn-outline-secondary btn-sm" href="${base}?visualizar=true" target="_blank" rel="noopener">${texto}</a>`
            : `<a class="btn btn-outline-secondary btn-sm" href="${base}" download>${texto}</a>`;
    }

    function historicoDocumentos(lista) {
        if (lista.length === 0) {
            return '';
        }

        const itens = lista.map((d) => `
            <li>
                <div>
                    <div>Validade ${escapar(formatarData(d.data_validade))}</div>
                    <small>${escapar(d.arquivo_nome)}</small>
                </div>
                <div class="d-flex flex-wrap gap-2">
                    ${linkArquivo(d, 'Ver', true)}
                    ${linkArquivo(d, 'Baixar', false)}
                    <button type="button" class="btn btn-outline-secondary btn-sm"
                        data-acao="editar" data-id="${escapar(d.id)}">Editar</button>
                    <button type="button" class="btn btn-outline-danger btn-sm"
                        data-acao="excluir" data-id="${escapar(d.id)}">Excluir</button>
                </div>
            </li>`).join('');

        return `<details class="historico-doc">
            <summary>Anteriores (${lista.length})</summary>
            <ul>${itens}</ul>
        </details>`;
    }

    function cartaoDocumento(tipo) {
        const doDoc = documentos.filter((d) => d.tipo === tipo);
        const vigente = doDoc.find((d) => d.situacao === 'VIGENTE');
        const anteriores = doDoc.filter((d) => d.situacao !== 'VIGENTE');
        const nome = NOMES_ITEM[tipo];

        let corpo;
        let seloTopo;

        if (vigente) {
            const tamanho = formatarTamanho(vigente.arquivo_tamanho);

            seloTopo = selo(vigente);
            corpo = `
                <div class="cartao-arquivo">
                    <i class="bi bi-file-earmark-pdf" aria-hidden="true"></i>
                    <div>
                        <strong>${escapar(vigente.arquivo_nome)}</strong>
                        <small class="text-secondary">${escapar(tamanho)}</small>
                    </div>
                </div>
                <dl class="cartao-datas">
                    <div><dt>Emissão</dt><dd>${escapar(formatarData(vigente.data_emissao))}</dd></div>
                    <div><dt>Validade</dt><dd>${escapar(formatarData(vigente.data_validade))}</dd></div>
                </dl>
                                <div class="cartao-acoes">
                    ${linkArquivo(vigente, 'Ver', true)}
                    ${linkArquivo(vigente, 'Baixar', false)}
                    <button type="button" class="btn btn-primary btn-sm"
                        data-acao="enviar" data-tipo="${tipo}">Renovar</button>
                    <button type="button" class="btn btn-outline-secondary btn-sm"
                        data-acao="editar" data-id="${escapar(vigente.id)}">Editar</button>
                    <button type="button" class="btn btn-outline-danger btn-sm"
                        data-acao="excluir" data-id="${escapar(vigente.id)}">Excluir</button>
                </div>
                <p class="dica-arrastar">Para renovar, arraste um PDF para este quadro.</p>`;
        } else {
            seloTopo = '<span class="selo selo-pendente">Sem cadastro</span>';
            corpo = `
                <button type="button" class="zona" data-acao="enviar" data-tipo="${tipo}">
                    <i class="bi bi-cloud-arrow-up" aria-hidden="true"></i>
                    <span>Arraste o PDF aqui ou clique para escolher</span>
                </button>`;
        }

        return `
            <section class="cartao-doc" data-tipo="${tipo}" aria-labelledby="titulo-${tipo}">
                <div class="cartao-topo">
                    <h2 id="titulo-${tipo}">${escapar(nome)}</h2>
                    ${seloTopo}
                </div>
                ${corpo}
                ${historicoDocumentos(anteriores)}
            </section>`;
    }

    function cartaoVistoria() {
        const vigente = vistorias.find((v) => v.situacao === 'VIGENTE');
        const anteriores = vistorias.filter((v) => v.situacao !== 'VIGENTE');
        const destino = `/vistorias.html?novo=1&veiculo_id=${encodeURIComponent(veiculoId)}`;
        const gerenciar = `/vistorias.html?busca=${encodeURIComponent(veiculo.placa)}&historico=1`;

        let seloTopo;
        let corpo;

        if (vigente) {
            seloTopo = selo(vigente);
            corpo = `
                <dl class="cartao-datas">
                    <div><dt>Realizada em</dt><dd>${escapar(formatarData(vigente.data_vistoria))}</dd></div>
                    <div><dt>Validade</dt><dd>${escapar(formatarData(vigente.data_validade))}</dd></div>
                </dl>
              <div class="cartao-acoes">
                    <a class="btn btn-primary btn-sm" href="${destino}">Renovar</a>
                    <a class="btn btn-outline-secondary btn-sm" href="${gerenciar}">Editar ou excluir</a>
                </div>`;
        } else {
            seloTopo = '<span class="selo selo-pendente">Sem cadastro</span>';
            corpo = `
                <p class="dica-arrastar">Nenhuma vistoria registrada para este veículo.</p>
                <div class="cartao-acoes">
                    <a class="btn btn-primary btn-sm" href="${destino}">Registrar vistoria</a>
                </div>`;
        }

        let historico = '';

        if (anteriores.length > 0) {
            const itens = anteriores.map((v) => `
                <li>
                    <div>Realizada em ${escapar(formatarData(v.data_vistoria))}, validade ${escapar(formatarData(v.data_validade))}</div>
                </li>`).join('');

            historico = `<details class="historico-doc">
                <summary>Anteriores (${anteriores.length})</summary>
                <ul>${itens}</ul>
            </details>`;
        }

        return `
            <section class="cartao-doc" aria-labelledby="titulo-VISTORIA">
                <div class="cartao-topo">
                    <h2 id="titulo-VISTORIA">Vistoria</h2>
                    ${seloTopo}
                </div>
                ${corpo}
                ${historico}
            </section>`;
    }

    function desenharCabecalho() {
        const passageiros =
            `${veiculo.qtd_passageiros} ${Number(veiculo.qtd_passageiros) === 1 ? 'passageiro' : 'passageiros'}`;
        const arce = veiculo.numero_arce
            ? `<span>ARCE ${escapar(veiculo.numero_arce)}</span>`
            : '';

        el('cabecalho').innerHTML = `
            <h1 class="placa-titulo">
                <span class="placa-mini placa-grande">${escapar(veiculo.placa)}</span>
                <span class="visually-hidden">Documentos do veículo ${escapar(veiculo.placa)}</span>
            </h1>
            <div>
                <div class="item-titulo">${escapar(veiculo.transportadora_nome)}</div>
                <div class="item-sub">
                    <span>${escapar(passageiros)}</span>
                    <span>RENAVAM ${escapar(veiculo.renavam)}</span>
                    ${arce}
                </div>
            </div>
            ${veiculo.ativo ? '' : '<span class="selo selo-pendente">Inativo</span>'}`;

        document.title = `${veiculo.placa} | CHECKCAR`;
    }

    function desenharCartoes() {
        el('cartoes').innerHTML =
            TIPOS_DOC.map(cartaoDocumento).join('') + cartaoVistoria();
    }

    // Vindo do Painel ou dos Alertas: destaca o quadro que precisa do PDF
    function destacarSeSolicitado() {
        if (!tipoDestaque) {
            return;
        }

        const tipo = tipoDestaque;

        tipoDestaque = null;
        window.history.replaceState(null, '', `/veiculo.html?id=${encodeURIComponent(veiculoId)}`);

        if (!TIPOS_DOC.includes(tipo)) {
            return;
        }

        const cartao = document.querySelector(`.cartao-doc[data-tipo="${tipo}"]`);

        if (cartao) {
            cartao.classList.add('destaque');
            cartao.scrollIntoView({ block: 'center' });
            avisarPagina(
                `Arraste o PDF de ${NOMES_ITEM[tipo]} para o quadro destacado ou clique nele para escolher o arquivo.`,
                'info'
            );
        }
    }

    async function carregar() {
        try {
            [veiculo, documentos, vistorias] = await Promise.all([
                api(`/api/admin/veiculos/${encodeURIComponent(veiculoId)}`),
                api(`/api/admin/documentos?veiculo_id=${encodeURIComponent(veiculoId)}&historico=true`),
                api(`/api/admin/vistorias?veiculo_id=${encodeURIComponent(veiculoId)}&historico=true`)
            ]);
        } catch (erro) {
            el('cabecalho').innerHTML = '';
            el('cartoes').innerHTML = '';
            avisarPagina(
                erro.status === 404 ? 'Veículo não encontrado.' : erro.message,
                'danger'
            );
            return;
        }

        desenharCabecalho();
        desenharCartoes();
        destacarSeSolicitado();
    }

    // ----- Envio -----

    function validarArquivo(arquivo) {
        if (!/\.pdf$/i.test(arquivo.name)) {
            return 'Envie um arquivo PDF.';
        }

        if (arquivo.size === 0) {
            return 'O arquivo está vazio.';
        }

        if (arquivo.size > MAX_TAMANHO_MB * 1024 * 1024) {
            return `Arquivo muito grande. O limite é de ${MAX_TAMANHO_MB} MB.`;
        }

        return '';
    }

    function documentoVigente(tipo) {
        return documentos.find((d) => d.tipo === tipo && d.situacao === 'VIGENTE') || null;
    }

    function receberArquivo(tipo, arquivo) {
        const problema = validarArquivo(arquivo);

        if (problema) {
            avisarPagina(problema, 'danger');
            return;
        }

        abrirEnvio(tipo, arquivo);
    }

    function abrirEnvio(tipo, arquivo) {
        const vigente = documentoVigente(tipo);
        const dica = el('dica-substituicao');

        envio = { tipo, arquivo };

        el('form-envio').reset();
        avisoForm('');

        el('modal-titulo').textContent = vigente
            ? `Renovar ${NOMES_ITEM[tipo]}`
            : `Enviar ${NOMES_ITEM[tipo]}`;
        el('resumo-arquivo').textContent = `${arquivo.name} (${formatarTamanho(arquivo.size)})`;

        if (vigente) {
            dica.textContent =
                `Este envio substitui o documento vigente, com validade em ${formatarData(vigente.data_validade)}. ` +
                'O anterior fica guardado na lista "Anteriores".';
            dica.classList.remove('d-none');
        } else {
            dica.classList.add('d-none');
        }

        modalEnvio.show();
    }

    function enviando(sim) {
        el('botao-salvar').disabled = sim;
        el('botao-salvar').textContent = sim ? 'Enviando...' : 'Enviar documento';
    }

    el('form-envio').addEventListener('submit', async (evento) => {
        evento.preventDefault();
        avisoForm('');

        if (!envio) {
            return;
        }

        const emissao = el('campo-emissao').value;
        const validade = el('campo-validade').value;

        if (!emissao || !validade) {
            avisoForm('Preencha a data de emissão e a data de validade.');
            return;
        }

        if (validade < emissao) {
            avisoForm('A validade não pode ser anterior à emissão.');
            return;
        }

        const substitui = documentoVigente(envio.tipo) !== null;
        const corpo = new FormData();

        corpo.append('veiculo_id', veiculoId);
        corpo.append('tipo', envio.tipo);
        corpo.append('data_emissao', emissao);
        corpo.append('data_validade', validade);
        corpo.append('arquivo', envio.arquivo);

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

        envio = null;
        modalEnvio.hide();
        avisarPagina(
            substitui
                ? 'Documento renovado. O anterior foi para a lista "Anteriores".'
                : resposta.mensagem,
            'success'
        );
        carregar();

        if (window.atualizarContadorAlertas) {
            window.atualizarContadorAlertas();
        }
    });

    el('modal-envio').addEventListener('shown.bs.modal', () => {
        el('campo-emissao').focus();
    });

    // ----- Editar -----

    const modalEditar = new bootstrap.Modal(el('modal-editar'));
    let editandoId = null;

    function avisoEditar(texto) {
        const caixa = el('aviso-editar');

        caixa.textContent = texto || '';
        caixa.classList.toggle('d-none', !texto);
    }

    function abrirEdicao(id) {
        const d = documentos.find((item) => item.id === id);

        if (!d) {
            return;
        }

        editandoId = id;

        el('form-editar').reset();
        el('editar-titulo').textContent = `Editar ${NOMES_ITEM[d.tipo]}`;
        el('editar-arquivo-atual').textContent =
            `${d.arquivo_nome} (${formatarTamanho(d.arquivo_tamanho)})`;
        el('editar-emissao').value = d.data_emissao;
        el('editar-validade').value = d.data_validade;
        el('editar-aviso-anterior').classList.toggle('d-none', d.situacao === 'VIGENTE');

        avisoEditar('');
        modalEditar.show();
    }

    el('form-editar').addEventListener('submit', async (evento) => {
        evento.preventDefault();
        avisoEditar('');

        if (!editandoId) {
            return;
        }

        const emissao = el('editar-emissao').value;
        const validade = el('editar-validade').value;
        const arquivo = el('editar-arquivo').files[0];

        if (!emissao || !validade) {
            avisoEditar('Preencha a data de emissão e a data de validade.');
            return;
        }

        if (validade < emissao) {
            avisoEditar('A validade não pode ser anterior à emissão.');
            return;
        }

        if (arquivo) {
            const problema = validarArquivo(arquivo);

            if (problema) {
                avisoEditar(problema);
                return;
            }
        }

        const corpo = new FormData();

        corpo.append('data_emissao', emissao);
        corpo.append('data_validade', validade);

        if (arquivo) {
            corpo.append('arquivo', arquivo);
        }

        const botao = el('editar-salvar');
        let resposta;

        botao.disabled = true;
        botao.textContent = 'Salvando...';

        try {
            resposta = await api(`/api/admin/documentos/${editandoId}`, {
                method: 'PUT',
                body: corpo
            });
        } catch (erro) {
            avisoEditar(erro.message);
            return;
        } finally {
            botao.disabled = false;
            botao.textContent = 'Salvar alterações';
        }

        editandoId = null;
        modalEditar.hide();
        avisarPagina(resposta.mensagem, 'success');
        carregar();

        if (window.atualizarContadorAlertas) {
            window.atualizarContadorAlertas();
        }
    });

    el('modal-editar').addEventListener('shown.bs.modal', () => {
        el('editar-emissao').focus();
    });

    // ----- Excluir -----

    const modalExcluirDoc = new bootstrap.Modal(el('modal-excluir-doc'));
    let alvoExclusao = null;

    function pedirExclusao(id) {
        const d = documentos.find((item) => item.id === id);

        if (!d) {
            return;
        }

        alvoExclusao = id;

        const nome = NOMES_ITEM[d.tipo];
        const base = `O documento ${nome} com validade em ${formatarData(d.data_validade)} ` +
            `(${d.arquivo_nome}) será apagado.`;
        let consequencia;

        if (d.situacao === 'VIGENTE') {
            const anterior = documentos
                .filter((x) => x.tipo === d.tipo && x.situacao !== 'VIGENTE')
                .sort((a, b) => Number(b.id) - Number(a.id))[0];

            consequencia = anterior
                ? `O anterior, com validade em ${formatarData(anterior.data_validade)}, volta a ser o vigente.`
                : `O veículo ficará sem ${nome} cadastrado.`;
        } else {
            consequencia = 'O documento vigente não é afetado.';
        }

        el('excluir-doc-titulo').textContent = `Excluir ${nome}`;
        el('excluir-doc-texto').textContent = `${base} ${consequencia}`;
        el('excluir-doc-confirmar').disabled = false;
        el('excluir-doc-confirmar').textContent = 'Excluir documento';
        el('aviso-excluir-doc').classList.add('d-none');
        modalExcluirDoc.show();
    }

    el('excluir-doc-confirmar').addEventListener('click', async () => {
        if (!alvoExclusao) {
            return;
        }

        const botao = el('excluir-doc-confirmar');
        let resposta;

        botao.disabled = true;
        botao.textContent = 'Excluindo...';

        try {
            resposta = await api(`/api/admin/documentos/${alvoExclusao}`, { method: 'DELETE' });
        } catch (erro) {
            el('aviso-excluir-doc').textContent = erro.message;
            el('aviso-excluir-doc').classList.remove('d-none');
            botao.disabled = false;
            botao.textContent = 'Excluir documento';
            return;
        }

        alvoExclusao = null;
        modalExcluirDoc.hide();
        avisarPagina(resposta.mensagem, 'success');
        carregar();

        if (window.atualizarContadorAlertas) {
            window.atualizarContadorAlertas();
        }
    });

    el('modal-excluir-doc').addEventListener('hidden.bs.modal', () => {
        alvoExclusao = null;
    });


    // ----- Clique no quadro: abre o seletor de arquivo -----

    el('cartoes').addEventListener('click', (evento) => {
        const botao = evento.target.closest('button[data-acao]');

        if (!botao) {
            return;
        }

        if (botao.dataset.acao === 'enviar') {
            tipoSeletor = botao.dataset.tipo;
            el('seletor-arquivo').value = '';
            el('seletor-arquivo').click();
        } else if (botao.dataset.acao === 'editar') {
            abrirEdicao(botao.dataset.id);
        } else if (botao.dataset.acao === 'excluir') {
            pedirExclusao(botao.dataset.id);
        }
    });

    el('seletor-arquivo').addEventListener('change', (evento) => {
        const arquivo = evento.target.files[0];

        if (arquivo && tipoSeletor) {
            receberArquivo(tipoSeletor, arquivo);
        }
    });

    // ----- Arrastar e soltar -----

    const cartoes = el('cartoes');

    function cartaoDoEvento(evento) {
        return evento.target.closest('.cartao-doc[data-tipo]');
    }

    function temArquivos(evento) {
        return Boolean(evento.dataTransfer) &&
            Array.from(evento.dataTransfer.types || []).includes('Files');
    }

    cartoes.addEventListener('dragover', (evento) => {
        const cartao = cartaoDoEvento(evento);

        if (!cartao || !temArquivos(evento)) {
            return;
        }

        evento.preventDefault();
        evento.dataTransfer.dropEffect = 'copy';
        cartao.classList.add('arrastando');
    });

    cartoes.addEventListener('dragleave', (evento) => {
        const cartao = cartaoDoEvento(evento);

        if (cartao && !cartao.contains(evento.relatedTarget)) {
            cartao.classList.remove('arrastando');
        }
    });

    cartoes.addEventListener('drop', (evento) => {
        const cartao = cartaoDoEvento(evento);

        if (!cartao || !temArquivos(evento)) {
            return;
        }

        evento.preventDefault();
        cartao.classList.remove('arrastando');

        const arquivos = evento.dataTransfer.files;

        if (arquivos.length !== 1) {
            avisarPagina('Solte um PDF por vez em cada quadro.', 'warning');
            return;
        }

        receberArquivo(cartao.dataset.tipo, arquivos[0]);
    });

    // Soltar um arquivo fora dos quadros não deve abrir o PDF e tirar você da tela
    ['dragover', 'drop'].forEach((nome) => {
        window.addEventListener(nome, (evento) => {
            if (temArquivos(evento)) {
                evento.preventDefault();
            }
        });
    });

    // ----- Início -----

    if (!/^\d+$/.test(veiculoId)) {
        window.sessaoPronta.then(() => {
            avisarPagina('Veículo não informado. Volte para a lista de documentos.', 'danger');
        }).catch(() => { });
    } else {
        window.sessaoPronta
            .then((usuario) => {
                if (usuario && usuario.perfil === 'ADMIN_SUPER') {
                    carregar();
                }
            })
            .catch(() => { });
    }
})();