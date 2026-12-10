(function () {
    const el = (id) => document.getElementById(id);

    // Prazo usado para sugerir a validade (altere aqui se a sua vistoria for diferente)
    const PRAZO_SUGERIDO_MESES = 12;

    let vistorias = [];
    let veiculos = [];
    let mapaVeiculos = new Map();
    let validadeEditada = false;
    let temporizadorAviso = null;

    const modalForm = new bootstrap.Modal(el('modal-vistoria'));

    // Vindo do Painel: abre o formulário já preenchido
    const params = new URLSearchParams(window.location.search);
    let abrirNovo = params.get('novo') === '1';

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
        const veiculo = mapaVeiculos.get(v.veiculo_id);
        const empresa = veiculo ? veiculo.transportadora_nome : '';
        const vigente = v.situacao === 'VIGENTE';

        return `
            <li class="${vigente ? '' : 'historico'}">
                <div class="d-ident">
                    <span class="placa-mini">${escapar(v.placa)}</span>
                    <div class="item-sub mt-1">${escapar(empresa)}</div>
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
                </div>
            </li>`;
    }

    function desenhar() {
        const termo = normalizar(el('busca').value.trim());
        const termoPlaca = termo.replace(/[^a-z0-9]/g, '');
        const situacao = el('filtro-situacao').value;
        const historico = el('mostrar-historico').checked;

        const filtradas = vistorias.filter((v) => {
            if (!historico && v.situacao !== 'VIGENTE') {
                return false;
            }

            if (situacao && (v.situacao !== 'VIGENTE' || v.status_validade !== situacao)) {
                return false;
            }

            if (!termo) {
                return true;
            }

            const veiculo = mapaVeiculos.get(v.veiculo_id);
            const empresa = veiculo ? normalizar(veiculo.transportadora_nome) : '';

            return (termoPlaca !== '' && normalizar(v.placa).includes(termoPlaca)) ||
                empresa.includes(termo);
        });

        const vazio = el('vazio');

        el('contagem').textContent = vistorias.length === 0
            ? ''
            : `${filtradas.length} vistoria${filtradas.length === 1 ? '' : 's'}`;

        el('lista').innerHTML = filtradas.map(linha).join('');

        if (vistorias.length === 0) {
            vazio.textContent = 'Nenhuma vistoria cadastrada ainda. Use "Nova vistoria" para registrar a primeira.';
            vazio.classList.remove('d-none');
        } else if (filtradas.length === 0) {
            vazio.textContent = 'Nenhuma vistoria encontrada com esses filtros.';
            vazio.classList.remove('d-none');
        } else {
            vazio.classList.add('d-none');
        }
    }

    async function carregar() {
        try {
            [vistorias, veiculos] = await Promise.all([
                api('/api/admin/vistorias?historico=true'),
                api('/api/admin/veiculos')
            ]);

            mapaVeiculos = new Map(veiculos.map((v) => [v.id, v]));

            desenhar();

        } catch (erro) {
            el('lista').innerHTML = '';
            el('vazio').textContent = 'Não foi possível carregar as vistorias.';
            el('vazio').classList.remove('d-none');
            avisarPagina(erro.message, 'danger');
        }
    }

    // ----- Cadastro e renovação -----

    function montarSelecaoVeiculos(selecionado) {
        const ativos = veiculos
            .filter((v) => v.ativo)
            .sort((a, b) => a.placa.localeCompare(b.placa));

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

    function vistoriaVigente() {
        const veiculoId = el('campo-veiculo').value;

        if (!veiculoId) {
            return null;
        }

        return vistorias.find((v) =>
            v.veiculo_id === veiculoId && v.situacao === 'VIGENTE'
        ) || null;
    }

    function atualizarDica() {
        const vigente = vistoriaVigente();
        const dica = el('dica-substituicao');

        el('modal-titulo').textContent = vigente ? 'Renovar vistoria' : 'Nova vistoria';

        if (!vigente) {
            dica.classList.add('d-none');
            return;
        }

        dica.textContent =
            `Este veículo já tem uma vistoria vigente, com validade em ${formatarData(vigente.data_validade)}. ` +
            'Este registro a substitui, e a anterior fica guardada no histórico.';
        dica.classList.remove('d-none');
    }

    function abrirFormulario(prefill) {
        const dados = prefill || {};

        el('form-vistoria').reset();
        validadeEditada = false;

        const total = montarSelecaoVeiculos(dados.veiculo_id);

        atualizarDica();
        avisoForm(total === 0 ? 'Cadastre um veículo ativo antes de registrar vistorias.' : '');
        modalForm.show();
    }

    function salvando(sim) {
        el('botao-salvar').disabled = sim;
        el('botao-salvar').textContent = sim ? 'Salvando...' : 'Salvar vistoria';
    }

    el('form-vistoria').addEventListener('submit', async (evento) => {
        evento.preventDefault();
        avisoForm('');

        const veiculoId = el('campo-veiculo').value;
        const dataVistoria = el('campo-vistoria').value;
        const validade = el('campo-validade').value;

        if (!veiculoId || !dataVistoria || !validade) {
            avisoForm('Preencha o veículo, a data da vistoria e a validade.');
            return;
        }

        if (validade < dataVistoria) {
            avisoForm('A validade não pode ser anterior à data da vistoria.');
            return;
        }

        const substitui = vistoriaVigente() !== null;

        salvando(true);

        let resposta;

        try {
            resposta = await api('/api/admin/vistorias', {
                method: 'POST',
                body: {
                    veiculo_id: veiculoId,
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
    });

    el('campo-veiculo').addEventListener('change', atualizarDica);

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
        el(el('campo-veiculo').value ? 'campo-vistoria' : 'campo-veiculo').focus();
    });

    // ----- Eventos da página -----

    el('botao-novo').addEventListener('click', () => abrirFormulario(null));

    el('busca').addEventListener('input', desenhar);
    el('filtro-situacao').addEventListener('change', desenhar);
    el('mostrar-historico').addEventListener('change', desenhar);

    el('lista').addEventListener('click', (evento) => {
        const botao = evento.target.closest('button[data-acao="renovar"]');

        if (!botao) {
            return;
        }

        const vistoria = vistorias.find((v) => v.id === botao.dataset.id);

        if (vistoria) {
            abrirFormulario({ veiculo_id: vistoria.veiculo_id });
        }
    });

    window.sessaoPronta
        .then(async (usuario) => {
            if (!usuario || usuario.perfil !== 'ADMIN_SUPER') {
                return;
            }

            await carregar();

            if (abrirNovo) {
                abrirNovo = false;
                window.history.replaceState(null, '', '/vistorias.html');
                abrirFormulario({ veiculo_id: params.get('veiculo_id') });
            }
        })
        .catch(() => {});
})();