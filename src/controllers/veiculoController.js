const pool = require('../db');
const { removerArquivo, removerPastaSeVazia } = require('../services/arquivoService');
const { textoLike, lerPaginacao, lerTexto } = require('../utils/busca');

// Limite de passageiros aceito no cadastro (altere aqui se precisar)
const MAX_PASSAGEIROS = 100;

function idValido(id) {
    return /^\d+$/.test(String(id));
}

// Valida e padroniza os dados recebidos (cadastro e edição)
function tratarDados(body) {
    const dados = body || {};

    const transportadoraId = String(dados.transportadora_id || '').trim();
    const placa = String(dados.placa || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const renavam = String(dados.renavam || '').replace(/\D/g, '');
    const qtd = Number(dados.qtd_passageiros);
    const numeroArce = String(dados.numero_arce || '').trim();

    if (!transportadoraId || !placa || !renavam || !dados.qtd_passageiros) {
        return {
            erro: 'Transportadora, placa, RENAVAM e quantidade de passageiros são obrigatórios.'
        };
    }

    if (!idValido(transportadoraId)) {
        return { erro: 'Transportadora inválida.' };
    }

    // Padrão antigo (ABC1234) ou Mercosul (ABC1D23)
    if (!/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(placa)) {
        return { erro: 'Placa inválida. Use o formato ABC1234 ou ABC1D23.' };
    }

    if (!/^\d{9,11}$/.test(renavam)) {
        return { erro: 'RENAVAM inválido. Informe de 9 a 11 números.' };
    }

    if (!Number.isInteger(qtd) || qtd < 1 || qtd > MAX_PASSAGEIROS) {
        return {
            erro: `Quantidade de passageiros inválida. Informe de 1 a ${MAX_PASSAGEIROS}.`
        };
    }

    if (numeroArce.length > 30) {
        return { erro: 'O número ARCE deve ter no máximo 30 caracteres.' };
    }

    return {
        dados: {
            transportadora_id: transportadoraId,
            placa,
            renavam,
            qtd_passageiros: qtd,
            numero_arce: numeroArce || null
        }
    };
}

// Confere se a transportadora existe e está ativa
async function transportadoraDisponivel(id) {
    const resultado = await pool.query(
        'SELECT ativo FROM transportadora WHERE id = $1',
        [id]
    );

    if (resultado.rows.length === 0) {
        return 'Transportadora não encontrada.';
    }

    if (!resultado.rows[0].ativo) {
        return 'A transportadora está desativada.';
    }

    return null;
}

// Traduz erro de duplicidade em mensagem
function mensagemDuplicado(error) {
    if (error.constraint === 'veiculo_placa_key') {
        return 'Esta placa já está cadastrada.';
    }

    if (error.constraint === 'veiculo_renavam_key') {
        return 'Este RENAVAM já está cadastrado.';
    }

    return 'Já existe um veículo com estes dados.';
}

// GET /api/admin/veiculos  (opcional: ?transportadora_id=1)
async function listar(req, res) {
    try {
        const { transportadora_id } = req.query;
        const parametros = [];
        let filtro = '';

        if (transportadora_id !== undefined) {
            if (!idValido(transportadora_id)) {
                return res.status(400).json({
                    mensagem: 'Transportadora inválida.'
                });
            }

            parametros.push(transportadora_id);
            filtro = 'WHERE v.transportadora_id = $1';
        }

        const resultado = await pool.query(
            `SELECT v.*, t.nome AS transportadora_nome
             FROM veiculo v
             JOIN transportadora t ON t.id = v.transportadora_id
             ${filtro}
             ORDER BY v.placa ASC`,
            parametros
        );

        return res.json(resultado.rows);

    } catch (error) {
        console.error('Erro ao listar veículos:', error);
        return res.status(500).json({
            mensagem: 'Erro ao consultar veículos.'
        });
    }
}

// GET /api/admin/veiculos/:id
async function buscar(req, res) {
    try {
        const { id } = req.params;

        if (!idValido(id)) {
            return res.status(400).json({ mensagem: 'ID inválido.' });
        }

        const resultado = await pool.query(
            `SELECT v.*, t.nome AS transportadora_nome
             FROM veiculo v
             JOIN transportadora t ON t.id = v.transportadora_id
             WHERE v.id = $1`,
            [id]
        );

        if (resultado.rows.length === 0) {
            return res.status(404).json({
                mensagem: 'Veículo não encontrado.'
            });
        }

        return res.json(resultado.rows[0]);

    } catch (error) {
        console.error('Erro ao consultar veículo:', error);
        return res.status(500).json({
            mensagem: 'Erro ao consultar veículo.'
        });
    }
}

// POST /api/admin/veiculos
async function criar(req, res) {
    try {
        const { erro, dados } = tratarDados(req.body);

        if (erro) {
            return res.status(400).json({ mensagem: erro });
        }

        const problema = await transportadoraDisponivel(dados.transportadora_id);

        if (problema) {
            return res.status(400).json({ mensagem: problema });
        }

        const resultado = await pool.query(
            `INSERT INTO veiculo
                (transportadora_id, placa, renavam, qtd_passageiros, numero_arce)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING *`,
            [
                dados.transportadora_id,
                dados.placa,
                dados.renavam,
                dados.qtd_passageiros,
                dados.numero_arce
            ]
        );

        return res.status(201).json({
            mensagem: 'Veículo cadastrado com sucesso.',
            veiculo: resultado.rows[0]
        });

    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ mensagem: mensagemDuplicado(error) });
        }

        console.error('Erro ao cadastrar veículo:', error);
        return res.status(500).json({
            mensagem: 'Erro ao cadastrar veículo.'
        });
    }
}

// PUT /api/admin/veiculos/:id
async function atualizar(req, res) {
    try {
        const { id } = req.params;

        if (!idValido(id)) {
            return res.status(400).json({ mensagem: 'ID inválido.' });
        }

        const { erro, dados } = tratarDados(req.body);

        if (erro) {
            return res.status(400).json({ mensagem: erro });
        }

        const problema = await transportadoraDisponivel(dados.transportadora_id);

        if (problema) {
            return res.status(400).json({ mensagem: problema });
        }

        const resultado = await pool.query(
            `UPDATE veiculo SET
                transportadora_id = $1,
                placa = $2,
                renavam = $3,
                qtd_passageiros = $4,
                numero_arce = $5,
                atualizado_em = CURRENT_TIMESTAMP
             WHERE id = $6
             RETURNING *`,
            [
                dados.transportadora_id,
                dados.placa,
                dados.renavam,
                dados.qtd_passageiros,
                dados.numero_arce,
                id
            ]
        );

        if (resultado.rows.length === 0) {
            return res.status(404).json({
                mensagem: 'Veículo não encontrado.'
            });
        }

        return res.json({
            mensagem: 'Veículo atualizado com sucesso.',
            veiculo: resultado.rows[0]
        });

    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ mensagem: mensagemDuplicado(error) });
        }

        console.error('Erro ao atualizar veículo:', error);
        return res.status(500).json({
            mensagem: 'Erro ao atualizar veículo.'
        });
    }
}

// PATCH /api/admin/veiculos/:id/status
async function alterarStatus(req, res) {
    try {
        const { id } = req.params;
        const { ativo } = req.body || {};

        if (!idValido(id)) {
            return res.status(400).json({ mensagem: 'ID inválido.' });
        }

        if (typeof ativo !== 'boolean') {
            return res.status(400).json({
                mensagem: 'Informe ativo como true ou false.'
            });
        }

        const resultado = await pool.query(
            `UPDATE veiculo
             SET ativo = $1,
                 atualizado_em = CURRENT_TIMESTAMP
             WHERE id = $2
             RETURNING *`,
            [ativo, id]
        );

        if (resultado.rows.length === 0) {
            return res.status(404).json({
                mensagem: 'Veículo não encontrado.'
            });
        }

        return res.json({
            mensagem: ativo
                ? 'Veículo ativado com sucesso.'
                : 'Veículo desativado com sucesso.',
            veiculo: resultado.rows[0]
        });

    } catch (error) {
        console.error('Erro ao alterar status do veículo:', error);
        return res.status(500).json({
            mensagem: 'Erro ao alterar status do veículo.'
        });
    }
}

// DELETE /api/admin/veiculos/:id
// Apaga o veículo e tudo que é dele: documentos (com os PDFs), vistorias e alertas
async function excluir(req, res) {
    let cliente = null;

    try {
        const { id } = req.params;

        if (!idValido(id)) {
            return res.status(400).json({ mensagem: 'ID inválido.' });
        }

        cliente = await pool.connect();
        await cliente.query('BEGIN');

        const veiculo = await cliente.query(
            'SELECT placa FROM veiculo WHERE id = $1',
            [id]
        );

        if (veiculo.rows.length === 0) {
            await cliente.query('ROLLBACK');
            return res.status(404).json({ mensagem: 'Veículo não encontrado.' });
        }

        const placa = veiculo.rows[0].placa;

        // Do mais dependente para o menos dependente
        await cliente.query(
            `DELETE FROM alerta_leitura
             WHERE veiculo_id = $1
                OR alerta_id IN (SELECT id FROM alerta WHERE veiculo_id = $1)`,
            [id]
        );

        await cliente.query('DELETE FROM alerta WHERE veiculo_id = $1', [id]);

        const documentos = await cliente.query(
            'DELETE FROM documento WHERE veiculo_id = $1 RETURNING arquivo_caminho',
            [id]
        );

        const vistorias = await cliente.query(
            'DELETE FROM vistoria WHERE veiculo_id = $1',
            [id]
        );

        await cliente.query('DELETE FROM veiculo WHERE id = $1', [id]);

        await cliente.query('COMMIT');

        // Os PDFs só são apagados depois de o banco confirmar, para nunca
        // ficar um registro apontando para um arquivo que não existe
        for (const linha of documentos.rows) {
            await removerArquivo(linha.arquivo_caminho);
        }

        await removerPastaSeVazia(id);

        const plural = (n, singular, pluralTexto) => `${n} ${n === 1 ? singular : pluralTexto}`;

        console.log(`[veiculos] ${placa} excluído pelo usuário ${req.usuario.id}.`);

        return res.json({
            mensagem: `Veículo ${placa} excluído, com ` +
                `${plural(documentos.rowCount, 'documento', 'documentos')} e ` +
                `${plural(vistorias.rowCount, 'vistoria', 'vistorias')}.`
        });

    } catch (error) {
        if (cliente) {
            await cliente.query('ROLLBACK').catch(() => {});
        }

        console.error('Erro ao excluir veículo:', error);
        return res.status(500).json({
            mensagem: 'Erro ao excluir veículo.'
        });

    } finally {
        if (cliente) {
            cliente.release();
        }
    }
}


// GET /api/admin/veiculos/busca
// Filtros: ?busca=&transportadora_id=&situacao=ATIVO|INATIVO&pagina=&limite=
async function pesquisar(req, res) {
    try {
        const { pagina, limite } = lerPaginacao(req.query);
        const busca = lerTexto(req.query.busca);
        const transportadoraId = lerTexto(req.query.transportadora_id, 20);
        const situacao = lerTexto(req.query.situacao, 10);

        if (transportadoraId && !idValido(transportadoraId)) {
            return res.status(400).json({ mensagem: 'Transportadora inválida.' });
        }

        if (situacao && !['ATIVO', 'INATIVO'].includes(situacao)) {
            return res.status(400).json({ mensagem: 'Situação inválida.' });
        }

        const condicoes = [];
        const parametros = [];

        if (transportadoraId) {
            parametros.push(transportadoraId);
            condicoes.push(`v.transportadora_id = $${parametros.length}`);
        }

        if (situacao) {
            condicoes.push(situacao === 'ATIVO' ? 'v.ativo = TRUE' : 'v.ativo = FALSE');
        }

        if (busca) {
            const partes = [];
            const placa = busca.toUpperCase().replace(/[^A-Z0-9]/g, '');
            const digitos = busca.replace(/\D/g, '');

            parametros.push(textoLike(busca));
            partes.push(`t.nome ILIKE $${parametros.length}`);
            partes.push(`v.numero_arce ILIKE $${parametros.length}`);

            if (placa) {
                parametros.push(textoLike(placa));
                partes.push(`v.placa ILIKE $${parametros.length}`);
            }

            if (digitos) {
                parametros.push(textoLike(digitos));
                partes.push(`v.renavam LIKE $${parametros.length}`);
            }

            condicoes.push(`(${partes.join(' OR ')})`);
        }

        const where = condicoes.length ? `WHERE ${condicoes.join(' AND ')}` : '';

        parametros.push(limite, (pagina - 1) * limite);
        const posLimite = parametros.length - 1;
        const posOffset = parametros.length;

        const resultado = await pool.query(
            `SELECT v.*,
                    t.nome AS transportadora_nome,
                    COUNT(*) OVER()::int AS total
             FROM veiculo v
             JOIN transportadora t ON t.id = v.transportadora_id
             ${where}
             ORDER BY v.ativo DESC, v.placa ASC
             LIMIT $${posLimite} OFFSET $${posOffset}`,
            parametros
        );

        const total = resultado.rows.length > 0 ? resultado.rows[0].total : 0;

        return res.json({
            total,
            pagina,
            limite,
            veiculos: resultado.rows.map(({ total: _total, ...veiculo }) => veiculo)
        });

    } catch (error) {
        console.error('Erro ao pesquisar veículos:', error);
        return res.status(500).json({
            mensagem: 'Erro ao consultar veículos.'
        });
    }
}


module.exports = {
    listar,
    pesquisar,
    buscar,
    criar,
    atualizar,
    alterarStatus,
    excluir
};