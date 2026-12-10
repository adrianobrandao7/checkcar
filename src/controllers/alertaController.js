const pool = require('../db');
const { HOJE, ITENS_VIGENTES, gerarAlertas } = require('../services/alertaService');
const { textoLike, lerPaginacao, lerTexto } = require('../utils/busca');

const NOMES = {
    CRLV: 'CRLV',
    LAUDO_TECNICO: 'Laudo técnico',
    LICENCA_VIAGEM: 'Licença de viagem',
    APOLICE: 'Apólice',
    VISTORIA: 'Vistoria'
};

// Só alertas de veículos ativos cujo item ainda é o vigente,
// e só o aviso mais recente de cada item (30, 15, 7, 1 ou 0 dias)
const BASE = `
    FROM alerta a
    JOIN veiculo v ON v.id = a.veiculo_id AND v.ativo = TRUE
    JOIN transportadora t ON t.id = v.transportadora_id
    WHERE EXISTS (
        SELECT 1
        FROM (${ITENS_VIGENTES}) i
        WHERE i.veiculo_id = a.veiculo_id
          AND i.tipo = a.tipo
          AND i.data_validade = a.data_vencimento
    )
    AND a.dias_antecedencia = (
        SELECT MIN(a2.dias_antecedencia)
        FROM alerta a2
        WHERE a2.veiculo_id = a.veiculo_id
          AND a2.tipo = a.tipo
          AND a2.data_vencimento = a.data_vencimento
    )
`;

// $1 é sempre o id do usuário logado
const NAO_LIDO = `
    NOT EXISTS (
        SELECT 1 FROM alerta_leitura l
        WHERE l.alerta_id = a.id AND l.usuario_id = $1::bigint
    )
`;

function idValido(id) {
    return /^\d+$/.test(String(id));
}

function montarMensagem(alerta) {
    const nome = NOMES[alerta.tipo] || alerta.tipo;
    const dias = alerta.dias_para_vencer;
    const veiculo = `do veículo ${alerta.placa}`;

    if (dias < 0) {
        const n = Math.abs(dias);
        return `${nome} ${veiculo} venceu há ${n} dia${n === 1 ? '' : 's'}.`;
    }

    if (dias === 0) {
        return `${nome} ${veiculo} vence hoje.`;
    }

    return `${nome} ${veiculo} vence em ${dias} dia${dias === 1 ? '' : 's'}.`;
}

// GET /api/admin/alertas
// Filtros opcionais: ?nao_lidos=true&veiculo_id=1
async function listar(req, res) {
    try {
        const { nao_lidos, veiculo_id } = req.query;
        const parametros = [req.usuario.id];
        let filtros = '';

        if (veiculo_id !== undefined) {
            if (!idValido(veiculo_id)) {
                return res.status(400).json({ mensagem: 'Veículo inválido.' });
            }

            parametros.push(veiculo_id);
            filtros += ` AND a.veiculo_id = $${parametros.length}`;
        }

        if (nao_lidos === 'true') {
            filtros += ` AND ${NAO_LIDO}`;
        }

        const resultado = await pool.query(
            `SELECT a.id,
                    a.veiculo_id,
                    v.placa,
                    t.nome AS transportadora_nome,
                    a.tipo,
                    to_char(a.data_vencimento, 'YYYY-MM-DD') AS data_vencimento,
                    a.dias_antecedencia,
                    (a.data_vencimento - ${HOJE}) AS dias_para_vencer,
                    a.criado_em,
                    EXISTS (
                        SELECT 1 FROM alerta_leitura l
                        WHERE l.alerta_id = a.id AND l.usuario_id = $1::bigint
                    ) AS lido
             ${BASE}
             ${filtros}
             ORDER BY (a.data_vencimento - ${HOJE}) ASC, a.id ASC`,
            parametros
        );

        const alertas = resultado.rows.map((alerta) => ({
            ...alerta,
            mensagem: montarMensagem(alerta)
        }));

        return res.json(alertas);

    } catch (error) {
        console.error('Erro ao listar alertas:', error);
        return res.status(500).json({
            mensagem: 'Erro ao consultar alertas.'
        });
    }
}

// GET /api/admin/alertas/resumo
async function resumo(req, res) {
    try {
        const resultado = await pool.query(
            `SELECT COUNT(*)::int AS nao_lidos
             ${BASE}
             AND ${NAO_LIDO}`,
            [req.usuario.id]
        );

        return res.json(resultado.rows[0]);

    } catch (error) {
        console.error('Erro ao resumir alertas:', error);
        return res.status(500).json({
            mensagem: 'Erro ao consultar alertas.'
        });
    }
}

// PATCH /api/admin/alertas/:id/lido
async function marcarLido(req, res) {
    try {
        const { id } = req.params;

        if (!idValido(id)) {
            return res.status(400).json({ mensagem: 'ID inválido.' });
        }

        const existe = await pool.query(
            'SELECT 1 FROM alerta WHERE id = $1',
            [id]
        );

        if (existe.rows.length === 0) {
            return res.status(404).json({ mensagem: 'Alerta não encontrado.' });
        }

        await pool.query(
            `INSERT INTO alerta_leitura (alerta_id, usuario_id)
             VALUES ($1, $2)
             ON CONFLICT (alerta_id, usuario_id) WHERE usuario_id IS NOT NULL
             DO NOTHING`,
            [id, req.usuario.id]
        );

        return res.json({ mensagem: 'Alerta marcado como lido.' });

    } catch (error) {
        console.error('Erro ao marcar alerta como lido:', error);
        return res.status(500).json({
            mensagem: 'Erro ao marcar alerta como lido.'
        });
    }
}

// POST /api/admin/alertas/marcar-todos-lidos
async function marcarTodosLidos(req, res) {
    try {
        const resultado = await pool.query(
            `INSERT INTO alerta_leitura (alerta_id, usuario_id)
             SELECT a.id, $1::bigint
             ${BASE}
             ON CONFLICT (alerta_id, usuario_id) WHERE usuario_id IS NOT NULL
             DO NOTHING
             RETURNING id`,
            [req.usuario.id]
        );

        return res.json({
            mensagem: 'Alertas marcados como lidos.',
            marcados: resultado.rowCount
        });

    } catch (error) {
        console.error('Erro ao marcar alertas como lidos:', error);
        return res.status(500).json({
            mensagem: 'Erro ao marcar alertas como lidos.'
        });
    }
}

// POST /api/admin/alertas/gerar  (dispara a geração na hora, sem esperar as 06:00)
async function gerar(req, res) {
    try {
        const criados = await gerarAlertas();

        return res.json({
            mensagem: 'Verificação concluída.',
            criados
        });

    } catch (error) {
        console.error('Erro ao gerar alertas:', error);
        return res.status(500).json({
            mensagem: 'Erro ao gerar alertas.'
        });
    }
}

// GET /api/admin/alertas/busca
// Filtros: ?busca=&transportadora_id=&tipo=&nao_lidos=true&pagina=&limite=
async function pesquisar(req, res) {
    try {
        const { pagina, limite } = lerPaginacao(req.query);
        const busca = lerTexto(req.query.busca);
        const transportadoraId = lerTexto(req.query.transportadora_id, 20);
        const tipo = lerTexto(req.query.tipo, 20);

        if (transportadoraId && !idValido(transportadoraId)) {
            return res.status(400).json({ mensagem: 'Transportadora inválida.' });
        }

        if (tipo && !Object.keys(NOMES).includes(tipo)) {
            return res.status(400).json({ mensagem: 'Tipo inválido.' });
        }

        // $1 é sempre o id do usuário logado
        const parametros = [req.usuario.id];
        let filtros = '';

        if (transportadoraId) {
            parametros.push(transportadoraId);
            filtros += ` AND t.id = $${parametros.length}`;
        }

        if (tipo) {
            parametros.push(tipo);
            filtros += ` AND a.tipo = $${parametros.length}`;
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

            filtros += ` AND (${partes.join(' OR ')})`;
        }

        if (req.query.nao_lidos === 'true') {
            filtros += ` AND ${NAO_LIDO}`;
        }

        parametros.push(limite, (pagina - 1) * limite);
        const posLimite = parametros.length - 1;
        const posOffset = parametros.length;

        const resultado = await pool.query(
            `SELECT a.id,
                    a.veiculo_id,
                    v.placa,
                    t.nome AS transportadora_nome,
                    a.tipo,
                    to_char(a.data_vencimento, 'YYYY-MM-DD') AS data_vencimento,
                    a.dias_antecedencia,
                    (a.data_vencimento - ${HOJE}) AS dias_para_vencer,
                    a.criado_em,
                    EXISTS (
                        SELECT 1 FROM alerta_leitura l
                        WHERE l.alerta_id = a.id AND l.usuario_id = $1::bigint
                    ) AS lido,
                    COUNT(*) OVER()::int AS total
             ${BASE}
             ${filtros}
             ORDER BY (a.data_vencimento - ${HOJE}) ASC, a.id ASC
             LIMIT $${posLimite} OFFSET $${posOffset}`,
            parametros
        );

        const total = resultado.rows.length > 0 ? resultado.rows[0].total : 0;

        return res.json({
            total,
            pagina,
            limite,
            alertas: resultado.rows.map(({ total: _total, ...alerta }) => ({
                ...alerta,
                mensagem: montarMensagem(alerta)
            }))
        });

    } catch (error) {
        console.error('Erro ao pesquisar alertas:', error);
        return res.status(500).json({
            mensagem: 'Erro ao consultar alertas.'
        });
    }
}

module.exports = {
    listar,
    pesquisar,
    resumo,
    marcarLido,
    marcarTodosLidos,
    gerar
};