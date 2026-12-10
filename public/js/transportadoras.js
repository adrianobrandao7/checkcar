(function () {
    const el = (id) => document.getElementById(id);

    const LIMITE = 20;

    let registros = [];   // transportadoras da página atual
    let pagina = 1;
    let total = 0;
    let requisicao = 0;
    let editandoId = null;
    let alvoStatus = null;
    let temporizadorBusca = null;
    let temporizadorAviso = null;

    const modalForm = new bootstrap.Modal(el('modal-transportadora'));
    const modalStatus = new bootstrap.Modal(el('modal-status'));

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

    function linha(t) {
        const quantidade = t.veiculos_ativos;
        const digitos = apenasDigitos(t.whatsapp);
        const contatos = [];

        if (t.email) {
            contatos.push(
                '<div class="contato"><i class="bi bi-envelope" aria-hidden="true"></i>' +
                `<a href="mailto:${escapar(t.email)}">${escapar(t.email)}</a></div>`
            );
        }

        if (digitos) {
            const numero = digitos.length <= 11 ? `55${digitos}` : digitos;

            contatos.push(
                '<div class="contato"><i class="bi bi-whatsapp" aria-hidden="true"></i>' +
                `<a href="https://wa.me/${numero}" target="_blank" rel="noopener noreferrer">` +
                `${escapar(formatarWhatsapp(digitos))}</a></div>`
            );
        }

        if (contatos.length === 0) {
            contatos.push('<div class="item-sub">Sem contato cadastrado</div>');
        }

        const numeroEmpresa = t.numero
            ? `<span>Nº ${escapar(t.numero)}</span>`
            : '';

        const selo = t.ativo
            ? '<span class="selo selo-ok">Ativa</span>'
            : '<span class="selo selo-pendente">Inativa</span>';

        const veiculos = quantidade > 0
            ? `<a href="/veiculos.html?transportadora_id=${escapar(t.id)}">${quantidade} ${quantidade === 1 ? 'veículo' : 'veículos'}</a>`
            : '0 veículos';

        return `
            <li class="${t.ativo ? '' : 'inativo'}">
                <div class="c-nome">
                    <div class="item-titulo">${escapar(t.nome)}</div>
                    <div class="item-sub">
                        <span>CNPJ ${escapar(formatarCnpj(t.cnpj))}</span>${numeroEmpresa}
                    </div>
                </div>
                <div class="c-contato">${contatos.join('')}</div>
                <div class="c-veiculos">${veiculos}</div>
                <div class="c-status">${selo}</div>
                <div class="c-acoes">
                    <button type="button" class="btn btn-outline-secondary btn-sm"
                        data-acao="editar" data-id="${escapar(t.id)}">Editar</button>
                    <button type="button" class="btn btn-outline-secondary btn-sm"
                        data-acao="status" data-id="${escapar(t.id)}">
                        ${t.ativo ? 'Desativar' : 'Reativar'}
                    </button>
                </div>
            </li>`;
    }

    function filtrosAtivos() {
        return el('busca').value.trim() !== '' || el('filtro-situacao').value !== '';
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

        if (el('filtro-situacao').value) {
            consulta.set('situacao', el('filtro-situacao').value);
        }

        let dados;

        try {
            dados = await api(`/api/admin/transportadoras/busca?${consulta}`);
        } catch (erro) {
            if (minha !== requisicao) {
                return;
            }

            el('lista').innerHTML = '';
            el('paginacao').classList.add('d-none');
            el('vazio').textContent = 'Não foi possível carregar as transportadoras.';
            el('vazio').classList.remove('d-none');
            avisarPagina(erro.message, 'danger');
            return;
        }

        // Uma resposta antiga não pode sobrescrever a mais recente
        if (minha !== requisicao) {
            return;
        }

        // A página deixou de existir (por exemplo, depois de filtrar)
        if (dados.transportadoras.length === 0 && pagina > 1) {
            pagina = 1;
            carregar();
            return;
        }

        registros = dados.transportadoras;
        total = dados.total;

        el('contagem').textContent = total === 0
            ? ''
            : `${total} transportadora${total === 1 ? '' : 's'}`;

        el('lista').innerHTML = registros.map(linha).join('');

        const vazio = el('vazio');

        if (registros.length === 0) {
            vazio.textContent = filtrosAtivos()
                ? 'Nenhuma transportadora encontrada com esses filtros.'
                : 'Nenhuma transportadora cadastrada ainda. Use "Nova transportadora" para começar.';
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

    // ----- Cadastro e edição -----

    function abrirFormulario(t) {
        editandoId = t ? t.id : null;

        el('modal-titulo').textContent = t ? 'Editar transportadora' : 'Nova transportadora';
        el('campo-nome').value = t ? t.nome : '';
        el('campo-cnpj').value = t ? formatarCnpj(t.cnpj) : '';
        el('campo-email').value = t && t.email ? t.email : '';
        el('campo-whatsapp').value = t && t.whatsapp ? formatarWhatsapp(t.whatsapp) : '';
        el('campo-numero').value = t && t.numero ? t.numero : '';

        avisoForm('');
        modalForm.show();
    }

    function salvando(sim) {
        el('botao-salvar').disabled = sim;
        el('botao-salvar').textContent = sim ? 'Salvando...' : 'Salvar';
    }

    el('form-transportadora').addEventListener('submit', async (evento) => {
        evento.preventDefault();
        avisoForm('');

        const dados = {
            nome: el('campo-nome').value.trim(),
            cnpj: el('campo-cnpj').value,
            email: el('campo-email').value.trim(),
            whatsapp: el('campo-whatsapp').value,
            numero: el('campo-numero').value.trim()
        };

        if (!dados.nome || !apenasDigitos(dados.cnpj)) {
            avisoForm('Informe o nome e o CNPJ.');
            return;
        }

        salvando(true);

        let resposta;

        try {
            resposta = await api(
                editandoId
                    ? `/api/admin/transportadoras/${editandoId}`
                    : '/api/admin/transportadoras',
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

    // Máscaras enquanto digita
    el('campo-cnpj').addEventListener('input', (evento) => {
        evento.target.value = formatarCnpj(evento.target.value);
    });

    el('campo-whatsapp').addEventListener('input', (evento) => {
        evento.target.value = formatarWhatsapp(evento.target.value);
    });

    el('modal-transportadora').addEventListener('shown.bs.modal', () => {
        el('campo-nome').focus();
    });

    // ----- Ativar e desativar -----

    function pedirStatus(id) {
        const t = registros.find((item) => item.id === id);

        if (!t) {
            return;
        }

        alvoStatus = { id, ativar: !t.ativo };

        el('status-titulo').textContent = alvoStatus.ativar
            ? 'Reativar transportadora'
            : 'Desativar transportadora';

        el('status-texto').textContent = alvoStatus.ativar
            ? `${t.nome} volta a aceitar novos veículos.`
            : `${t.nome} deixa de aceitar novos veículos. Os dados e os documentos continuam guardados, e você pode reativá-la quando quiser.`;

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
                `/api/admin/transportadoras/${alvoStatus.id}/status`,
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
    });

    // ----- Eventos da página -----

    el('botao-nova').addEventListener('click', () => abrirFormulario(null));

    el('busca').addEventListener('input', () => {
        clearTimeout(temporizadorBusca);
        temporizadorBusca = setTimeout(recomecar, 300);
    });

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
            abrirFormulario(registros.find((t) => t.id === id));
        } else {
            pedirStatus(id);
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