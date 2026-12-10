const pool = require('../db');
const { HOJE, ITENS_VIGENTES } = require('../services/alertaService');

// Quantos itens aparecem em "Precisa de atenção"
const LIMITE_ATENCAO = 15;

// Cada veículo ativo tem 5 itens acompanhados. Cruzamos veículo x item
// com o que está vigente para saber a situação de cada um.
const SITUACAO = `
    WITH grade AS (
        SELECT v.id AS veiculo_id,
               v.placa,
               t.nome AS transportadora_nome,
               tp.tipo
        FROM veiculo v
        JOIN transportadora t ON t.id = v.transportadora_id
        CROSS JOIN (VALUES
            ('CRLV'), ('LAUDO_TECNICO'), ('LICENCA_VIAGEM'), ('APOLICE'), ('VISTORIA')
        ) AS tp(tipo)
        WHERE v.ativo = TRUE
    ),
    situacao AS (
        SELECT g.veiculo_id,
               g.placa,
               g.transportadora_nome,
               g.tipo,
               i.data_validade,
               (i.data_validade - ${HOJE}) AS dias,
               CASE
                   WHEN i.data_validade IS NULL THEN 'SEM_CADASTRO'
                   WHEN i.data_validade < ${HOJE} THEN 'VENCIDO'
                   WHEN i.data_validade <= ${HOJE} + 30 THEN 'A_VENCER'
                   ELSE 'EM_DIA'
               END AS status
        FROM grade g
        LEFT JOIN (${ITENS_VIGENTES}) i
               ON i.veiculo_id = g.veiculo_id AND i.tipo = g.tipo
    )
`;

// GET /api/admin/painel
async function resumo(req, res) {
    try {
        const [contagem, atencao, totais] = await Promise.all([
            pool.query(
                `${SITUACAO}
                 SELECT status, COUNT(*)::int AS total
                 FROM situacao
                 GROUP BY status`
            ),
            pool.query(
                `${SITUACAO}
                 SELECT veiculo_id,
                        placa,
                        transportadora_nome,
                        tipo,
                        status,
                        dias,
                        to_char(data_validade, 'YYYY-MM-DD') AS data_validade
                 FROM situacao
                 WHERE status <> 'EM_DIA'
                 ORDER BY CASE status
                              WHEN 'VENCIDO' THEN 0
                              WHEN 'A_VENCER' THEN 1
                              ELSE 2
                          END,
                          dias ASC NULLS LAST,
                          placa ASC,
                          CASE tipo
                              WHEN 'CRLV' THEN 0
                              WHEN 'LAUDO_TECNICO' THEN 1
                              WHEN 'LICENCA_VIAGEM' THEN 2
                              WHEN 'APOLICE' THEN 3
                              ELSE 4
                          END
                 LIMIT $1`,
                [LIMITE_ATENCAO]
            ),
            pool.query(
                `SELECT (SELECT COUNT(*) FROM veiculo WHERE ativo = TRUE)::int AS veiculos_ativos,
                        (SELECT COUNT(*) FROM transportadora WHERE ativo = TRUE)::int AS transportadoras_ativas`
            )
        ]);

        const numeros = { VENCIDO: 0, A_VENCER: 0, EM_DIA: 0, SEM_CADASTRO: 0 };

        contagem.rows.forEach((linha) => {
            numeros[linha.status] = linha.total;
        });

        return res.json({
            veiculos_ativos: totais.rows[0].veiculos_ativos,
            transportadoras_ativas: totais.rows[0].transportadoras_ativas,
            vencidos: numeros.VENCIDO,
            a_vencer: numeros.A_VENCER,
            em_dia: numeros.EM_DIA,
            sem_cadastro: numeros.SEM_CADASTRO,
            total_atencao: numeros.VENCIDO + numeros.A_VENCER + numeros.SEM_CADASTRO,
            limite: LIMITE_ATENCAO,
            atencao: atencao.rows
        });

    } catch (error) {
        console.error('Erro ao montar o painel:', error);
        return res.status(500).json({
            mensagem: 'Erro ao consultar o painel.'
        });
    }
}

module.exports = {
    resumo
};