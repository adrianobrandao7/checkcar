const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const pool = require('../db');

// Pasta privada dos PDFs (fora de public, nunca servida pelo express.static)
const PASTA_DOCUMENTOS = path.join(__dirname, '../../storage/documentos');

const TIPOS = ['CRLV', 'LAUDO_TECNICO', 'LICENCA_VIAGEM', 'APOLICE'];

// "Hoje" na data de Fortaleza, para o vencimento não virar um dia antes da hora
const HOJE = "(NOW() AT TIME ZONE 'America/Fortaleza')::date";

// Colunas devolvidas ao cliente (o caminho interno do arquivo não sai da API)
const COLUNAS = `
    d.id,
    d.veiculo_id,
    v.placa,
    d.tipo,
    to_char(d.data_emissao, 'YYYY-MM-DD') AS data_emissao,
    to_char(d.data_validade, 'YYYY-MM-DD') AS data_validade,
    d.arquivo_nome,
    d.arquivo_tamanho,
    d.situacao,
    (d.data_validade - ${HOJE}) AS dias_para_vencer,
    CASE
        WHEN d.data_validade < ${HOJE} THEN 'VENCIDO'
        WHEN d.data_validade <= ${HOJE} + 30 THEN 'A_VENCER'
        ELSE 'EM_DIA'
    END AS status_validade,
    d.criado_em
`;

function idValido(id) {
    return /^\d+$/.test(String(id));
}

// Aceita só datas reais no formato AAAA-MM-DD
function dataValida(texto) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
        return false;
    }

    const data = new Date(`${texto}T00:00:00Z`);
    return !Number.isNaN(data.getTime()) &&
        data.toISOString().slice(0, 10) === texto;
}

// O multer entrega o nome do arquivo em latin1; converte para UTF-8
function limparNomeOriginal(nome) {
    const convertido = Buffer.from(String(nome || ''), 'latin1').toString('utf8');

    return convertido
        .replace(/[\\/\r\n\0]/g, '_')
        .trim()
        .slice(0, 255) || 'documento.pdf';
}

// GET /api/admin/documentos
// Filtros opcionais: ?veiculo_id=1&tipo=CRLV&historico=true
async function listar(req, res) {
    try {
        const { veiculo_id, tipo, historico } = req.query;
        const condicoes = [];
        const parametros = [];

        if (veiculo_id !== undefined) {
            if (!idValido(veiculo_id)) {
                return res.status(400).json({ mensagem: 'Veículo inválido.' });
            }

            parametros.push(veiculo_id);
            condicoes.push(`d.veiculo_id = $${parametros.length}`);
        }

        if (tipo !== undefined) {
            if (!TIPOS.includes(tipo)) {
                return res.status(400).json({ mensagem: 'Tipo de documento inválido.' });
            }

            parametros.push(tipo);
            condicoes.push(`d.tipo = $${parametros.length}`);
        }

        // Por padrão só os vigentes; historico=true traz também os substituídos
        if (historico !== 'true') {
            condicoes.push("d.situacao = 'VIGENTE'");
        }

        const where = condicoes.length ? `WHERE ${condicoes.join(' AND ')}` : '';

        const resultado = await pool.query(
            `SELECT ${COLUNAS}
             FROM documento d
             JOIN veiculo v ON v.id = d.veiculo_id
             ${where}
             ORDER BY v.placa ASC, d.tipo ASC, d.data_validade DESC`,
            parametros
        );

        return res.json(resultado.rows);

    } catch (error) {
        console.error('Erro ao listar documentos:', error);
        return res.status(500).json({
            mensagem: 'Erro ao consultar documentos.'
        });
    }
}

// GET /api/admin/documentos/:id
async function buscar(req, res) {
    try {
        const { id } = req.params;

        if (!idValido(id)) {
            return res.status(400).json({ mensagem: 'ID inválido.' });
        }

        const resultado = await pool.query(
            `SELECT ${COLUNAS}
             FROM documento d
             JOIN veiculo v ON v.id = d.veiculo_id
             WHERE d.id = $1`,
            [id]
        );

        if (resultado.rows.length === 0) {
            return res.status(404).json({ mensagem: 'Documento não encontrado.' });
        }

        return res.json(resultado.rows[0]);

    } catch (error) {
        console.error('Erro ao consultar documento:', error);
        return res.status(500).json({
            mensagem: 'Erro ao consultar documento.'
        });
    }
}

// GET /api/admin/documentos/:id/arquivo  (?visualizar=true abre no navegador)
async function baixar(req, res) {
    try {
        const { id } = req.params;

        if (!idValido(id)) {
            return res.status(400).json({ mensagem: 'ID inválido.' });
        }

        const resultado = await pool.query(
            'SELECT arquivo_caminho, arquivo_nome FROM documento WHERE id = $1',
            [id]
        );

        if (resultado.rows.length === 0) {
            return res.status(404).json({ mensagem: 'Documento não encontrado.' });
        }

        const { arquivo_caminho, arquivo_nome } = resultado.rows[0];
        const caminho = path.resolve(PASTA_DOCUMENTOS, arquivo_caminho);

        // Garante que o caminho não escapa da pasta de documentos
        if (!caminho.startsWith(path.resolve(PASTA_DOCUMENTOS) + path.sep)) {
            console.error('Caminho de documento fora da pasta permitida:', id);
            return res.status(500).json({ mensagem: 'Erro ao localizar o arquivo.' });
        }

        if (!fs.existsSync(caminho)) {
            console.error('Arquivo do documento não encontrado em disco:', id);
            return res.status(404).json({
                mensagem: 'O arquivo deste documento não foi encontrado.'
            });
        }

        if (req.query.visualizar === 'true') {
            return res.sendFile(caminho, {
                headers: {
                    'Content-Type': 'application/pdf',
                    'Content-Disposition': 'inline'
                }
            });
        }

        return res.download(caminho, arquivo_nome);

    } catch (error) {
        console.error('Erro ao baixar documento:', error);
        return res.status(500).json({
            mensagem: 'Erro ao baixar o documento.'
        });
    }
}

// POST /api/admin/documentos  (multipart/form-data)
// Campos: veiculo_id, tipo, data_emissao, data_validade, arquivo (PDF)
async function criar(req, res) {
    let caminhoGravado = null;
    let cliente = null;

    try {
        const corpo = req.body || {};
        const veiculoId = String(corpo.veiculo_id || '').trim();
        const tipo = String(corpo.tipo || '').trim();
        const dataEmissao = String(corpo.data_emissao || '').trim();
        const dataValidade = String(corpo.data_validade || '').trim();

        if (!veiculoId || !tipo || !dataEmissao || !dataValidade) {
            return res.status(400).json({
                mensagem: 'Veículo, tipo, data de emissão e data de validade são obrigatórios.'
            });
        }

        if (!req.file) {
            return res.status(400).json({
                mensagem: 'Envie o arquivo PDF no campo "arquivo".'
            });
        }

        if (!idValido(veiculoId)) {
            return res.status(400).json({ mensagem: 'Veículo inválido.' });
        }

        if (!TIPOS.includes(tipo)) {
            return res.status(400).json({
                mensagem: `Tipo inválido. Use: ${TIPOS.join(', ')}.`
            });
        }

        if (!dataValida(dataEmissao) || !dataValida(dataValidade)) {
            return res.status(400).json({
                mensagem: 'Datas inválidas. Use o formato AAAA-MM-DD.'
            });
        }

        if (dataValidade < dataEmissao) {
            return res.status(400).json({
                mensagem: 'A validade não pode ser anterior à emissão.'
            });
        }

        // Confere o conteúdo: todo PDF real começa com "%PDF-"
        if (req.file.buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
            return res.status(400).json({
                mensagem: 'O arquivo enviado não é um PDF válido.'
            });
        }

        const veiculo = await pool.query(
            'SELECT id FROM veiculo WHERE id = $1',
            [veiculoId]
        );

        if (veiculo.rows.length === 0) {
            return res.status(404).json({ mensagem: 'Veículo não encontrado.' });
        }

        // Grava o arquivo com nome aleatório, dentro da pasta do veículo
        const caminhoRelativo = path.join(veiculoId, `${crypto.randomUUID()}.pdf`);
        const caminhoAbsoluto = path.join(PASTA_DOCUMENTOS, caminhoRelativo);

        await fs.promises.mkdir(path.dirname(caminhoAbsoluto), { recursive: true });
        await fs.promises.writeFile(caminhoAbsoluto, req.file.buffer, { flag: 'wx' });
        caminhoGravado = caminhoAbsoluto;

        // Renovação: o vigente vira SUBSTITUIDO e o novo entra como VIGENTE
        cliente = await pool.connect();
        await cliente.query('BEGIN');

        await cliente.query(
            `UPDATE documento
             SET situacao = 'SUBSTITUIDO',
                 atualizado_em = CURRENT_TIMESTAMP
             WHERE veiculo_id = $1 AND tipo = $2 AND situacao = 'VIGENTE'`,
            [veiculoId, tipo]
        );

        const inserido = await cliente.query(
            `INSERT INTO documento
                (veiculo_id, tipo, data_emissao, data_validade,
                 arquivo_caminho, arquivo_nome, arquivo_tamanho)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             RETURNING id`,
            [
                veiculoId,
                tipo,
                dataEmissao,
                dataValidade,
                caminhoRelativo,
                limparNomeOriginal(req.file.originalname),
                req.file.size
            ]
        );

        await cliente.query('COMMIT');

        const documento = await pool.query(
            `SELECT ${COLUNAS}
             FROM documento d
             JOIN veiculo v ON v.id = d.veiculo_id
             WHERE d.id = $1`,
            [inserido.rows[0].id]
        );

        return res.status(201).json({
            mensagem: 'Documento cadastrado com sucesso.',
            documento: documento.rows[0]
        });

    } catch (error) {
        if (cliente) {
            await cliente.query('ROLLBACK').catch(() => {});
        }

        // Se o banco falhou, não deixa o PDF órfão no disco
        if (caminhoGravado) {
            await fs.promises.unlink(caminhoGravado).catch(() => {});
        }

        console.error('Erro ao cadastrar documento:', error);
        return res.status(500).json({
            mensagem: 'Erro ao cadastrar documento.'
        });

    } finally {
        if (cliente) {
            cliente.release();
        }
    }
}


// Itens acompanhados por veículo: 4 documentos + vistoria
const TOTAL_ITENS = 5;

const FILTROS_SITUACAO = {
    VENCIDO: 'vencidos > 0',
    A_VENCER: 'a_vencer > 0',
    SEM_CADASTRO: 'sem_cadastro > 0',
    EM_DIA: 'vencidos = 0 AND a_vencer = 0 AND sem_cadastro = 0'
};

// Escapa % e _ para a busca por texto não tratá-los como curinga
function textoLike(texto) {
    return `%${texto.replace(/[\\%_]/g, '\\$&')}%`;
}

// GET /api/admin/documentos/resumo
// Uma linha por veículo ativo, com a situação de cada item.
// Filtros: ?busca=&transportadora_id=&situacao=&pagina=&limite=
async function resumo(req, res) {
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

        if (transportadoraId && !idValido(transportadoraId)) {
            return res.status(400).json({ mensagem: 'Transportadora inválida.' });
        }

        if (situacao && !FILTROS_SITUACAO[situacao]) {
            return res.status(400).json({ mensagem: 'Situação inválida.' });
        }

        const condicoes = ['v.ativo = TRUE'];
        const parametros = [];

        if (transportadoraId) {
            parametros.push(transportadoraId);
            condicoes.push(`v.transportadora_id = $${parametros.length}`);
        }

        if (busca) {
            const partes = [];
            const placa = busca.toUpperCase().replace(/[^A-Z0-9]/g, '');
            const digitos = busca.replace(/\D/g, '');

            parametros.push(textoLike(busca));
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

        const filtroSituacao = situacao ? FILTROS_SITUACAO[situacao] : 'TRUE';

        parametros.push(limite, (pagina - 1) * limite);
        const posLimite = parametros.length - 1;
        const posOffset = parametros.length;

        const resultado = await pool.query(
            `WITH itens AS (
                SELECT veiculo_id, tipo, data_validade
                FROM documento
                WHERE situacao = 'VIGENTE'
                UNION ALL
                SELECT veiculo_id, 'VISTORIA'::varchar, data_validade
                FROM vistoria
                WHERE situacao = 'VIGENTE'
            ),
            resumo AS (
                SELECT v.id,
                       v.placa,
                       v.qtd_passageiros,
                       t.nome AS transportadora_nome,
                       COALESCE(
                           json_object_agg(
                               i.tipo,
                               json_build_object(
                                   'data_validade', to_char(i.data_validade, 'YYYY-MM-DD'),
                                   'dias_para_vencer', (i.data_validade - ${HOJE})
                               )
                           ) FILTER (WHERE i.tipo IS NOT NULL),
                           '{}'::json
                       ) AS itens,
                       COUNT(*) FILTER (WHERE i.data_validade < ${HOJE})::int AS vencidos,
                       COUNT(*) FILTER (
                           WHERE i.data_validade >= ${HOJE}
                             AND i.data_validade <= ${HOJE} + 30
                       )::int AS a_vencer,
                       (${TOTAL_ITENS} - COUNT(i.tipo))::int AS sem_cadastro
                FROM veiculo v
                JOIN transportadora t ON t.id = v.transportadora_id
                LEFT JOIN itens i ON i.veiculo_id = v.id
                WHERE ${condicoes.join(' AND ')}
                GROUP BY v.id, t.nome
            )
            SELECT *, COUNT(*) OVER()::int AS total
            FROM resumo
            WHERE ${filtroSituacao}
            ORDER BY (vencidos > 0) DESC,
                     (a_vencer > 0) DESC,
                     (sem_cadastro > 0) DESC,
                     placa ASC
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
        console.error('Erro ao resumir documentos por veículo:', error);
        return res.status(500).json({
            mensagem: 'Erro ao consultar os veículos.'
        });
    }
}




module.exports = {
    listar,
    buscar,
    baixar,
    criar, 
    resumo
};