const pool = require('../db');
const { dataValida } = require('../utils/datas');
const { gerarAlertas } = require('../services/alertaService');

// "Hoje" na data de Fortaleza, para o vencimento não virar um dia antes da hora
const HOJE = "(NOW() AT TIME ZONE 'America/Fortaleza')::date";

const COLUNAS = `
    s.id,
    s.veiculo_id,
    v.placa,
    to_char(s.data_vistoria, 'YYYY-MM-DD') AS data_vistoria,
    to_char(s.data_validade, 'YYYY-MM-DD') AS data_validade,
    s.situacao,
    (s.data_validade - ${HOJE}) AS dias_para_vencer,
    CASE
        WHEN s.data_validade < ${HOJE} THEN 'VENCIDO'
        WHEN s.data_validade <= ${HOJE} + 30 THEN 'A_VENCER'
        ELSE 'EM_DIA'
    END AS status_validade,
    s.criado_em
`;

function idValido(id) {
    return /^\d+$/.test(String(id));
}

// GET /api/admin/vistorias
// Filtros opcionais: ?veiculo_id=1&historico=true
async function listar(req, res) {
    try {
        const { veiculo_id, historico } = req.query;
        const condicoes = [];
        const parametros = [];

        if (veiculo_id !== undefined) {
            if (!idValido(veiculo_id)) {
                return res.status(400).json({ mensagem: 'Veículo inválido.' });
            }

            parametros.push(veiculo_id);
            condicoes.push(`s.veiculo_id = $${parametros.length}`);
        }

        // Por padrão só as vigentes; historico=true traz também as substituídas
        if (historico !== 'true') {
            condicoes.push("s.situacao = 'VIGENTE'");
        }

        const where = condicoes.length ? `WHERE ${condicoes.join(' AND ')}` : '';

        const resultado = await pool.query(
            `SELECT ${COLUNAS}
             FROM vistoria s
             JOIN veiculo v ON v.id = s.veiculo_id
             ${where}
             ORDER BY v.placa ASC, s.data_validade DESC`,
            parametros
        );

        return res.json(resultado.rows);

    } catch (error) {
        console.error('Erro ao listar vistorias:', error);
        return res.status(500).json({
            mensagem: 'Erro ao consultar vistorias.'
        });
    }
}

// GET /api/admin/vistorias/:id
async function buscar(req, res) {
    try {
        const { id } = req.params;

        if (!idValido(id)) {
            return res.status(400).json({ mensagem: 'ID inválido.' });
        }

        const resultado = await pool.query(
            `SELECT ${COLUNAS}
             FROM vistoria s
             JOIN veiculo v ON v.id = s.veiculo_id
             WHERE s.id = $1`,
            [id]
        );

        if (resultado.rows.length === 0) {
            return res.status(404).json({ mensagem: 'Vistoria não encontrada.' });
        }

        return res.json(resultado.rows[0]);

    } catch (error) {
        console.error('Erro ao consultar vistoria:', error);
        return res.status(500).json({
            mensagem: 'Erro ao consultar vistoria.'
        });
    }
}

// POST /api/admin/vistorias
// Campos: veiculo_id, data_vistoria, data_validade
async function criar(req, res) {
    let cliente = null;

    try {
        const corpo = req.body || {};
        const veiculoId = String(corpo.veiculo_id || '').trim();
        const dataVistoria = String(corpo.data_vistoria || '').trim();
        const dataValidade = String(corpo.data_validade || '').trim();

        if (!veiculoId || !dataVistoria || !dataValidade) {
            return res.status(400).json({
                mensagem: 'Veículo, data da vistoria e data de validade são obrigatórios.'
            });
        }

        if (!idValido(veiculoId)) {
            return res.status(400).json({ mensagem: 'Veículo inválido.' });
        }

        if (!dataValida(dataVistoria) || !dataValida(dataValidade)) {
            return res.status(400).json({
                mensagem: 'Datas inválidas. Use o formato AAAA-MM-DD.'
            });
        }

        if (dataValidade < dataVistoria) {
            return res.status(400).json({
                mensagem: 'A validade não pode ser anterior à data da vistoria.'
            });
        }

        const veiculo = await pool.query(
            'SELECT id FROM veiculo WHERE id = $1',
            [veiculoId]
        );

        if (veiculo.rows.length === 0) {
            return res.status(404).json({ mensagem: 'Veículo não encontrado.' });
        }

        // Renovação: a vigente vira SUBSTITUIDO e a nova entra como VIGENTE
        cliente = await pool.connect();
        await cliente.query('BEGIN');

        await cliente.query(
            `UPDATE vistoria
             SET situacao = 'SUBSTITUIDO',
                 atualizado_em = CURRENT_TIMESTAMP
             WHERE veiculo_id = $1 AND situacao = 'VIGENTE'`,
            [veiculoId]
        );

        const inserida = await cliente.query(
            `INSERT INTO vistoria (veiculo_id, data_vistoria, data_validade)
             VALUES ($1, $2, $3)
             RETURNING id`,
            [veiculoId, dataVistoria, dataValidade]
        );

        await cliente.query('COMMIT');

        
        // A vistoria nova já gera os alertas, sem esperar as 06:00
        await atualizarAlertas();

        const vistoria = await pool.query(
            `SELECT ${COLUNAS}
             FROM vistoria s
             JOIN veiculo v ON v.id = s.veiculo_id
             WHERE s.id = $1`,
            [inserida.rows[0].id]
        );

        return res.status(201).json({
            mensagem: 'Vistoria cadastrada com sucesso.',
            vistoria: vistoria.rows[0]
        });

    } catch (error) {
        if (cliente) {
            await cliente.query('ROLLBACK').catch(() => {});
        }

        // Dois cadastros simultâneos para o mesmo veículo
        if (error.code === '23505') {
            return res.status(409).json({
                mensagem: 'Já existe um cadastro de vistoria em andamento para este veículo. Tente novamente.'
            });
        }

        console.error('Erro ao cadastrar vistoria:', error);
        return res.status(500).json({
            mensagem: 'Erro ao cadastrar vistoria.'
        });

    } finally {
        if (cliente) {
            cliente.release();
        }
    }
}



// Recalcula os alertas logo após uma alteração (sem esperar as 06:00)
async function atualizarAlertas() {
    try {
        await gerarAlertas();
    } catch (error) {
        console.error('[alertas] Falha ao atualizar após alteração:', error.message);
    }
}

// Remove os alertas de uma validade que deixou de valer
// (só se nenhuma vistoria vigente do veículo ainda usa essa data)
async function limparAlertasAntigos(cliente, veiculoId, dataValidade) {
    await cliente.query(
        `DELETE FROM alerta
         WHERE veiculo_id = $1
           AND tipo = 'VISTORIA'
           AND data_vencimento = $2
           AND NOT EXISTS (
               SELECT 1 FROM vistoria s
               WHERE s.veiculo_id = $1
                 AND s.situacao = 'VIGENTE'
                 AND s.data_validade = $2
           )`,
        [veiculoId, dataValidade]
    );
}

const FILTROS_SITUACAO = {
    VENCIDO: `s.data_validade < ${HOJE}`,
    A_VENCER: `s.data_validade >= ${HOJE} AND s.data_validade <= ${HOJE} + 30`,
    EM_DIA: `s.data_validade > ${HOJE} + 30`
};

// Escapa % e _ para a busca por texto não tratá-los como curinga
function textoLike(texto) {
    return `%${texto.replace(/[\\%_]/g, '\\$&')}%`;
}

// GET /api/admin/vistorias/busca
// Lista paginada. Filtros: ?busca=&transportadora_id=&situacao=&historico=true&pagina=&limite=
async function pesquisar(req, res) {
    try {
        const pagina = Math.max(parseInt(req.query.pagina, 10) || 1, 1);
        const limite = Math.min(Math.max(parseInt(req.query.limite, 10) || 20, 1), 100);

        const busca = typeof req.query.busca === 'string'
            ? req.query.busca.trim().slice(0, 60)
            : '';
        const transportadoraId = typeof req.query.transportadora_id === 'string'
            ? req.query.transportadora_id
            : '';
        const situacao = typeof req.query.situacao === 'string'
            ? req.query.situacao
            : '';
        const historico = req.query.historico === 'true';

        if (transportadoraId && !idValido(transportadoraId)) {
            return res.status(400).json({ mensagem: 'Transportadora inválida.' });
        }

        if (situacao && !FILTROS_SITUACAO[situacao]) {
            return res.status(400).json({ mensagem: 'Situação inválida.' });
        }

        const condicoes = ['v.ativo = TRUE'];
        const parametros = [];

        // Filtrar por situação só faz sentido para as vigentes
        if (!historico || situacao) {
            condicoes.push("s.situacao = 'VIGENTE'");
        }

        if (situacao) {
            condicoes.push(FILTROS_SITUACAO[situacao]);
        }

        if (transportadoraId) {
            parametros.push(transportadoraId);
            condicoes.push(`v.transportadora_id = $${parametros.length}`);
        }

        if (busca) {
            const partes = [];
            const placa = busca.toUpperCase().replace(/[^A-Z0-9]/g, '');

            parametros.push(textoLike(busca));
            partes.push(`t.nome ILIKE $${parametros.length}`);

            if (placa) {
                parametros.push(textoLike(placa));
                partes.push(`v.placa ILIKE $${parametros.length}`);
            }

            condicoes.push(`(${partes.join(' OR ')})`);
        }

        parametros.push(limite, (pagina - 1) * limite);
        const posLimite = parametros.length - 1;
        const posOffset = parametros.length;

        const resultado = await pool.query(
            `SELECT ${COLUNAS},
                    t.nome AS transportadora_nome,
                    COUNT(*) OVER()::int AS total
             FROM vistoria s
             JOIN veiculo v ON v.id = s.veiculo_id
             JOIN transportadora t ON t.id = v.transportadora_id
             WHERE ${condicoes.join(' AND ')}
             ORDER BY (s.situacao = 'VIGENTE') DESC,
                      CASE WHEN s.situacao = 'VIGENTE' THEN s.data_validade END ASC,
                      v.placa ASC,
                      s.data_validade DESC
             LIMIT $${posLimite} OFFSET $${posOffset}`,
            parametros
        );

        const total = resultado.rows.length > 0 ? resultado.rows[0].total : 0;

        return res.json({
            total,
            pagina,
            limite,
            vistorias: resultado.rows.map(({ total: _total, ...vistoria }) => vistoria)
        });

    } catch (error) {
        console.error('Erro ao pesquisar vistorias:', error);
        return res.status(500).json({
            mensagem: 'Erro ao consultar vistorias.'
        });
    }
}

// PUT /api/admin/vistorias/:id
// Campos: data_vistoria, data_validade (o veículo não muda)
async function atualizar(req, res) {
    let cliente = null;

    try {
        const { id } = req.params;

        if (!idValido(id)) {
            return res.status(400).json({ mensagem: 'ID inválido.' });
        }

        const corpo = req.body || {};
        const dataVistoria = String(corpo.data_vistoria || '').trim();
        const dataValidade = String(corpo.data_validade || '').trim();

        if (!dataVistoria || !dataValidade) {
            return res.status(400).json({
                mensagem: 'Data da vistoria e data de validade são obrigatórias.'
            });
        }

        if (!dataValida(dataVistoria) || !dataValida(dataValidade)) {
            return res.status(400).json({
                mensagem: 'Datas inválidas. Use o formato AAAA-MM-DD.'
            });
        }

        if (dataValidade < dataVistoria) {
            return res.status(400).json({
                mensagem: 'A validade não pode ser anterior à data da vistoria.'
            });
        }

        cliente = await pool.connect();
        await cliente.query('BEGIN');

        const atual = await cliente.query(
            `SELECT veiculo_id,
                    to_char(data_validade, 'YYYY-MM-DD') AS data_validade
             FROM vistoria
             WHERE id = $1
             FOR UPDATE`,
            [id]
        );

        if (atual.rows.length === 0) {
            await cliente.query('ROLLBACK');
            return res.status(404).json({ mensagem: 'Vistoria não encontrada.' });
        }

        const antiga = atual.rows[0];

        await cliente.query(
            `UPDATE vistoria
             SET data_vistoria = $1,
                 data_validade = $2,
                 atualizado_em = CURRENT_TIMESTAMP
             WHERE id = $3`,
            [dataVistoria, dataValidade, id]
        );

        if (dataValidade !== antiga.data_validade) {
            await limparAlertasAntigos(cliente, antiga.veiculo_id, antiga.data_validade);
        }

        await cliente.query('COMMIT');

        await atualizarAlertas();

        const vistoria = await pool.query(
            `SELECT ${COLUNAS}
             FROM vistoria s
             JOIN veiculo v ON v.id = s.veiculo_id
             WHERE s.id = $1`,
            [id]
        );

        return res.json({
            mensagem: 'Vistoria atualizada com sucesso.',
            vistoria: vistoria.rows[0]
        });

    } catch (error) {
        if (cliente) {
            await cliente.query('ROLLBACK').catch(() => {});
        }

        console.error('Erro ao atualizar vistoria:', error);
        return res.status(500).json({
            mensagem: 'Erro ao atualizar vistoria.'
        });

    } finally {
        if (cliente) {
            cliente.release();
        }
    }
}

// DELETE /api/admin/vistorias/:id
// Se era a vigente, a anterior do mesmo veículo volta a valer.
async function excluir(req, res) {
    let cliente = null;

    try {
        const { id } = req.params;

        if (!idValido(id)) {
            return res.status(400).json({ mensagem: 'ID inválido.' });
        }

        cliente = await pool.connect();
        await cliente.query('BEGIN');

        const atual = await cliente.query(
            `SELECT veiculo_id, situacao,
                    to_char(data_validade, 'YYYY-MM-DD') AS data_validade
             FROM vistoria
             WHERE id = $1
             FOR UPDATE`,
            [id]
        );

        if (atual.rows.length === 0) {
            await cliente.query('ROLLBACK');
            return res.status(404).json({ mensagem: 'Vistoria não encontrada.' });
        }

        const vistoria = atual.rows[0];

        await cliente.query('DELETE FROM vistoria WHERE id = $1', [id]);

        let promovida = null;

        if (vistoria.situacao === 'VIGENTE') {
            const anterior = await cliente.query(
                `UPDATE vistoria
                 SET situacao = 'VIGENTE',
                     atualizado_em = CURRENT_TIMESTAMP
                 WHERE id = (
                     SELECT id FROM vistoria
                     WHERE veiculo_id = $1 AND situacao = 'SUBSTITUIDO'
                     ORDER BY id DESC
                     LIMIT 1
                 )
                 RETURNING to_char(data_validade, 'YYYY-MM-DD') AS data_validade`,
                [vistoria.veiculo_id]
            );

            promovida = anterior.rows[0] || null;
        }

        await limparAlertasAntigos(cliente, vistoria.veiculo_id, vistoria.data_validade);

        await cliente.query('COMMIT');

        await atualizarAlertas();

        console.log(`[vistorias] Vistoria ${id} excluída pelo usuário ${req.usuario.id}.`);

        return res.json({
            mensagem: promovida
                ? 'Vistoria excluída. A anterior, com validade em ' +
                  `${promovida.data_validade.split('-').reverse().join('/')}, voltou a ser a vigente.`
                : 'Vistoria excluída.'
        });

    } catch (error) {
        if (cliente) {
            await cliente.query('ROLLBACK').catch(() => {});
        }

        console.error('Erro ao excluir vistoria:', error);
        return res.status(500).json({
            mensagem: 'Erro ao excluir vistoria.'
        });

    } finally {
        if (cliente) {
            cliente.release();
        }
    }
}


module.exports = {
    listar,
    pesquisar,
    buscar,
    criar,
    atualizar,
    excluir
};