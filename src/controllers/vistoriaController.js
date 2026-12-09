const pool = require('../db');
const { dataValida } = require('../utils/datas');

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

module.exports = {
    listar,
    buscar,
    criar
};