const pool = require('../db');
const { HOJE, ITENS_VIGENTES } = require('./alertaService');
const { textoLike } = require('../utils/busca');

const TIPOS = ['CRLV', 'LAUDO_TECNICO', 'LICENCA_VIAGEM', 'APOLICE', 'VISTORIA'];
const SITUACOES = ['VENCIDO', 'A_VENCER', 'SEM_CADASTRO', 'EM_DIA'];

// Máximo de veículos em um PDF (altere aqui se precisar)
const LIMITE_PDF = 2000;

// Um veículo entra na situação escolhida se algum dos itens avaliados estiver nela
// (Em dia: todos os itens avaliados em dia)
const FILTRO_SITUACAO = {
    VENCIDO: 'tem_vencido',
    A_VENCER: 'tem_a_vencer',
    SEM_CADASTRO: 'tem_sem_cadastro',
    EM_DIA: 'NOT (tem_vencido OR tem_a_vencer OR tem_sem_cadastro)'
};

// Monta as etapas da consulta. Os mesmos filtros servem para o resumo e para a lista.
function montarBase(filtros) {
    const parametros = [];
    const condicoes = ['v.ativo = TRUE'];

    if (filtros.transportadoraId) {
        parametros.push(filtros.transportadoraId);
        condicoes.push(`v.transportadora_id = $${parametros.length}`);
    }

    if (filtros.busca) {
        const partes = [];
        const placa = filtros.busca.toUpperCase().replace(/[^A-Z0-9]/g, '');
        const digitos = filtros.busca.replace(/\D/g, '');

        parametros.push(textoLike(filtros.busca));
        partes.push(`t.nome ILIKE $${parametros.length}`);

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

    // Item avaliado (vazio = todos os itens)
    parametros.push(filtros.tipo || null);
    const posTipo = parametros.length;

    const filtroSituacao = filtros.situacao ? FILTRO_SITUACAO[filtros.situacao] : 'TRUE';

    const sql = `
        WITH itens AS (${ITENS_VIGENTES}),
        filtrados AS (
            SELECT v.id, v.placa, v.qtd_passageiros, v.numero_arce,
                   t.id AS transportadora_id, t.nome AS transportadora_nome
            FROM veiculo v
            JOIN transportadora t ON t.id = v.transportadora_id
            WHERE ${condicoes.join(' AND ')}
        ),
        grade AS (
            SELECT f.id AS veiculo_id,
                   tp.tipo,
                   i.data_validade,
                   (i.data_validade - ${HOJE}) AS dias,
                   CASE
                       WHEN i.data_validade IS NULL THEN 'SEM_CADASTRO'
                       WHEN i.data_validade < ${HOJE} THEN 'VENCIDO'
                       WHEN i.data_validade <= ${HOJE} + 30 THEN 'A_VENCER'
                       ELSE 'EM_DIA'
                   END AS status,
                   ($${posTipo}::text IS NULL OR tp.tipo = $${posTipo}::text) AS alvo
            FROM filtrados f
            CROSS JOIN (VALUES
                ('CRLV'), ('LAUDO_TECNICO'), ('LICENCA_VIAGEM'), ('APOLICE'), ('VISTORIA')
            ) AS tp(tipo)
            LEFT JOIN itens i ON i.veiculo_id = f.id AND i.tipo = tp.tipo
        ),
        por_veiculo AS (
            SELECT g.veiculo_id,
                   COALESCE(BOOL_OR(g.status = 'VENCIDO') FILTER (WHERE g.alvo), FALSE) AS tem_vencido,
                   COALESCE(BOOL_OR(g.status = 'A_VENCER') FILTER (WHERE g.alvo), FALSE) AS tem_a_vencer,
                   COALESCE(BOOL_OR(g.status = 'SEM_CADASTRO') FILTER (WHERE g.alvo), FALSE) AS tem_sem_cadastro,
                   json_object_agg(
                       g.tipo,
                       json_build_object(
                           'data_validade', to_char(g.data_validade, 'YYYY-MM-DD'),
                           'dias_para_vencer', g.dias,
                           'status', g.status
                       )
                   ) AS itens
            FROM grade g
            GROUP BY g.veiculo_id
        ),
        selecionados AS (
            SELECT f.*, pv.itens, pv.tem_vencido, pv.tem_a_vencer, pv.tem_sem_cadastro
            FROM filtrados f
            JOIN por_veiculo pv ON pv.veiculo_id = f.id
            WHERE ${filtroSituacao}
        )
    `;

    return { sql, parametros };
}

// filtros: { transportadoraId, busca, tipo, situacao }
// opcoes:  { pagina, limite, ordem: 'urgencia' | 'transportadora' }
async function consultar(filtros, { pagina = 1, limite = 20, ordem = 'urgencia' } = {}) {
    const { sql, parametros } = montarBase(filtros);

    const ordenacao = ordem === 'transportadora'
        ? 's.transportadora_nome ASC, s.transportadora_id ASC, s.placa ASC'
        : 's.tem_vencido DESC, s.tem_a_vencer DESC, s.tem_sem_cadastro DESC, s.placa ASC';

    const [contagem, linhas] = await Promise.all([
        // Resumo: itens dos veículos listados (dos itens avaliados)
        pool.query(
            `${sql}
             SELECT g.status, COUNT(*)::int AS total
             FROM grade g
             JOIN selecionados s ON s.id = g.veiculo_id
             WHERE g.alvo
             GROUP BY g.status`,
            parametros
        ),
        pool.query(
            `${sql}
             SELECT s.id, s.placa, s.qtd_passageiros, s.numero_arce,
                    s.transportadora_id, s.transportadora_nome, s.itens,
                    COUNT(*) OVER()::int AS total
             FROM selecionados s
             ORDER BY ${ordenacao}
             LIMIT $${parametros.length + 1} OFFSET $${parametros.length + 2}`,
            [...parametros, limite, (pagina - 1) * limite]
        )
    ]);

    const resumo = { vencidos: 0, a_vencer: 0, em_dia: 0, sem_cadastro: 0 };

    contagem.rows.forEach((linha) => {
        if (linha.status === 'VENCIDO') resumo.vencidos = linha.total;
        if (linha.status === 'A_VENCER') resumo.a_vencer = linha.total;
        if (linha.status === 'EM_DIA') resumo.em_dia = linha.total;
        if (linha.status === 'SEM_CADASTRO') resumo.sem_cadastro = linha.total;
    });

    const total = linhas.rows.length > 0 ? linhas.rows[0].total : 0;

    return {
        total,
        pagina,
        limite,
        resumo,
        veiculos: linhas.rows.map(({ total: _total, ...veiculo }) => veiculo)
    };
}

module.exports = {
    TIPOS,
    SITUACOES,
    LIMITE_PDF,
    consultar
};