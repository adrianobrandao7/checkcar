const pool = require('../db');
const { limparCnpj, validarCnpj } = require('../utils/cnpj');
const { textoLike, lerPaginacao, lerTexto } = require('../utils/busca');

// Valida e padroniza os dados recebidos (usado no cadastro e na edição)
function tratarDados(body) {
    const dados = body || {};

    const nome = String(dados.nome || '').trim();
    const cnpj = limparCnpj(dados.cnpj);
    const email = String(dados.email || '').trim();
    const whatsapp = String(dados.whatsapp || '').replace(/\D/g, '');
    const numero = String(dados.numero || '').trim();

    if (!nome || !cnpj) {
        return { erro: 'Nome e CNPJ são obrigatórios.' };
    }

    if (nome.length > 150) {
        return { erro: 'O nome deve ter no máximo 150 caracteres.' };
    }

    if (!validarCnpj(cnpj)) {
        return { erro: 'CNPJ inválido.' };
    }

    if (email && (email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
        return { erro: 'E-mail inválido.' };
    }

    if (whatsapp && !/^\d{10,15}$/.test(whatsapp)) {
        return { erro: 'WhatsApp inválido. Informe o DDD e o número.' };
    }

    if (numero.length > 30) {
        return { erro: 'O número da transportadora deve ter no máximo 30 caracteres.' };
    }

    return {
        dados: {
            nome,
            cnpj,
            email: email || null,
            whatsapp: whatsapp || null,
            numero: numero || null
        }
    };
}

function idValido(id) {
    return /^\d+$/.test(id);
}

// GET /api/admin/transportadoras
async function listar(req, res) {
    try {
        const resultado = await pool.query(
            'SELECT * FROM transportadora ORDER BY nome ASC'
        );

        return res.json(resultado.rows);

    } catch (error) {
        console.error('Erro ao listar transportadoras:', error);
        return res.status(500).json({
            mensagem: 'Erro ao consultar transportadoras.'
        });
    }
}

// GET /api/admin/transportadoras/:id
async function buscar(req, res) {
    try {
        const { id } = req.params;

        if (!idValido(id)) {
            return res.status(400).json({ mensagem: 'ID inválido.' });
        }

        const resultado = await pool.query(
            'SELECT * FROM transportadora WHERE id = $1',
            [id]
        );

        if (resultado.rows.length === 0) {
            return res.status(404).json({
                mensagem: 'Transportadora não encontrada.'
            });
        }

        return res.json(resultado.rows[0]);

    } catch (error) {
        console.error('Erro ao consultar transportadora:', error);
        return res.status(500).json({
            mensagem: 'Erro ao consultar transportadora.'
        });
    }
}

// POST /api/admin/transportadoras
async function criar(req, res) {
    try {
        const { erro, dados } = tratarDados(req.body);

        if (erro) {
            return res.status(400).json({ mensagem: erro });
        }

        const resultado = await pool.query(
            `INSERT INTO transportadora (nome, cnpj, email, whatsapp, numero)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING *`,
            [dados.nome, dados.cnpj, dados.email, dados.whatsapp, dados.numero]
        );

        return res.status(201).json({
            mensagem: 'Transportadora cadastrada com sucesso.',
            transportadora: resultado.rows[0]
        });

    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({
                mensagem: 'Este CNPJ já está cadastrado.'
            });
        }

        console.error('Erro ao cadastrar transportadora:', error);
        return res.status(500).json({
            mensagem: 'Erro ao cadastrar transportadora.'
        });
    }
}

// PUT /api/admin/transportadoras/:id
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

        const resultado = await pool.query(
            `UPDATE transportadora SET
                nome = $1,
                cnpj = $2,
                email = $3,
                whatsapp = $4,
                numero = $5,
                atualizado_em = CURRENT_TIMESTAMP
             WHERE id = $6
             RETURNING *`,
            [dados.nome, dados.cnpj, dados.email, dados.whatsapp, dados.numero, id]
        );

        if (resultado.rows.length === 0) {
            return res.status(404).json({
                mensagem: 'Transportadora não encontrada.'
            });
        }

        return res.json({
            mensagem: 'Transportadora atualizada com sucesso.',
            transportadora: resultado.rows[0]
        });

    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({
                mensagem: 'Este CNPJ já pertence a outra transportadora.'
            });
        }

        console.error('Erro ao atualizar transportadora:', error);
        return res.status(500).json({
            mensagem: 'Erro ao atualizar transportadora.'
        });
    }
}

// PATCH /api/admin/transportadoras/:id/status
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
            `UPDATE transportadora
             SET ativo = $1,
                 atualizado_em = CURRENT_TIMESTAMP
             WHERE id = $2
             RETURNING *`,
            [ativo, id]
        );

        if (resultado.rows.length === 0) {
            return res.status(404).json({
                mensagem: 'Transportadora não encontrada.'
            });
        }

        return res.json({
            mensagem: ativo
                ? 'Transportadora ativada com sucesso.'
                : 'Transportadora desativada com sucesso.',
            transportadora: resultado.rows[0]
        });

    } catch (error) {
        console.error('Erro ao alterar status:', error);
        return res.status(500).json({
            mensagem: 'Erro ao alterar status da transportadora.'
        });
    }
}


// GET /api/admin/transportadoras/busca
// Filtros: ?busca=&situacao=ATIVA|INATIVA&pagina=&limite=
async function pesquisar(req, res) {
    try {
        const { pagina, limite } = lerPaginacao(req.query);
        const busca = lerTexto(req.query.busca);
        const situacao = lerTexto(req.query.situacao, 10);

        if (situacao && !['ATIVA', 'INATIVA'].includes(situacao)) {
            return res.status(400).json({ mensagem: 'Situação inválida.' });
        }

        const condicoes = [];
        const parametros = [];

        if (situacao) {
            condicoes.push(situacao === 'ATIVA' ? 't.ativo = TRUE' : 't.ativo = FALSE');
        }

        if (busca) {
            const partes = [];
            const digitos = busca.replace(/\D/g, '');

            parametros.push(textoLike(busca));
            partes.push(`t.nome ILIKE $${parametros.length}`);
            partes.push(`t.numero ILIKE $${parametros.length}`);

            if (digitos) {
                parametros.push(textoLike(digitos));
                partes.push(`t.cnpj LIKE $${parametros.length}`);
            }

            condicoes.push(`(${partes.join(' OR ')})`);
        }

        const where = condicoes.length ? `WHERE ${condicoes.join(' AND ')}` : '';

        parametros.push(limite, (pagina - 1) * limite);
        const posLimite = parametros.length - 1;
        const posOffset = parametros.length;

        const resultado = await pool.query(
            `SELECT t.*,
                    (SELECT COUNT(*) FROM veiculo v
                     WHERE v.transportadora_id = t.id AND v.ativo = TRUE)::int AS veiculos_ativos,
                    COUNT(*) OVER()::int AS total
             FROM transportadora t
             ${where}
             ORDER BY t.ativo DESC, t.nome ASC
             LIMIT $${posLimite} OFFSET $${posOffset}`,
            parametros
        );

        const total = resultado.rows.length > 0 ? resultado.rows[0].total : 0;

        return res.json({
            total,
            pagina,
            limite,
            transportadoras: resultado.rows.map(({ total: _total, ...t }) => t)
        });

    } catch (error) {
        console.error('Erro ao pesquisar transportadoras:', error);
        return res.status(500).json({
            mensagem: 'Erro ao consultar transportadoras.'
        });
    }
}

module.exports = {
    listar,
    pesquisar,
    buscar,
    criar,
    atualizar,
    alterarStatus
};