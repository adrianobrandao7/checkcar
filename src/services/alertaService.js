const pool = require('../db');

// "Hoje" na data de Fortaleza
const HOJE = "(NOW() AT TIME ZONE 'America/Fortaleza')::date";

// Tudo que tem validade e está vigente (documentos + vistoria)
const ITENS_VIGENTES = `
    SELECT veiculo_id, tipo, data_validade
    FROM documento
    WHERE situacao = 'VIGENTE'
    UNION ALL
    SELECT veiculo_id, 'VISTORIA'::varchar AS tipo, data_validade
    FROM vistoria
    WHERE situacao = 'VIGENTE'
`;

// Hora da verificação diária: 06:00 em Fortaleza (UTC-3) = 09:00 UTC
const HORA_UTC = 9;

// Cria os alertas que faltam. Devolve quantos foram criados.
async function gerarAlertas() {
    const resultado = await pool.query(`
        INSERT INTO alerta (veiculo_id, tipo, data_vencimento, dias_antecedencia)
        SELECT i.veiculo_id,
               i.tipo,
               i.data_validade,
               MIN(e.dias)::smallint
        FROM (${ITENS_VIGENTES}) i
        JOIN veiculo v ON v.id = i.veiculo_id AND v.ativo = TRUE
        JOIN (VALUES (30), (15), (7), (1), (0)) AS e(dias)
          ON i.data_validade - e.dias <= ${HOJE}
        GROUP BY i.veiculo_id, i.tipo, i.data_validade
        ON CONFLICT (veiculo_id, tipo, data_vencimento, dias_antecedencia)
        DO NOTHING
        RETURNING id
    `);

    return resultado.rowCount;
}

function msAteProximaExecucao() {
    const agora = new Date();

    const proxima = new Date(Date.UTC(
        agora.getUTCFullYear(),
        agora.getUTCMonth(),
        agora.getUTCDate(),
        HORA_UTC, 0, 0
    ));

    if (proxima <= agora) {
        proxima.setUTCDate(proxima.getUTCDate() + 1);
    }

    return proxima.getTime() - agora.getTime();
}

async function executar(origem) {
    try {
        const criados = await gerarAlertas();
        console.log(`[alertas] (${origem}) ${criados} alerta(s) novo(s).`);
    } catch (error) {
        console.error('[alertas] Erro ao gerar alertas:', error);
    }
}

function agendarProxima() {
    setTimeout(async () => {
        await executar('diária');
        agendarProxima();
    }, msAteProximaExecucao());
}

// Chamado uma vez quando o servidor sobe
function iniciarAgendamento() {
    executar('inicialização');
    agendarProxima();
}

module.exports = {
    HOJE,
    ITENS_VIGENTES,
    gerarAlertas,
    iniciarAgendamento
};