
const express = require('express');
const pool = require('../db/connection');

const {
    autenticar,
    permitirPerfis
} = require('../middlewares/auth');

const router = express.Router();

// Todas as rotas exigem ADMIN_SUPER
router.use(autenticar, permitirPerfis('ADMIN_SUPER'));

// Remove caracteres que não sejam números
function limparCnpj(cnpj) {
    return String(cnpj || '').replace(/\D/g, '');
}

// Valida CNPJ
function validarCnpj(cnpj) {
    const numeros = limparCnpj(cnpj);

    if (numeros.length !== 14 || /^(\d)\1{13}$/.test(numeros)) {
        return false;
    }

    const calcularDigito = (base, pesos) => {
        const soma = base
            .split('')
            .reduce((total, numero, indice) => {
                return total + Number(numero) * pesos[indice];
            }, 0);

        const resto = soma % 11;
        return resto < 2 ? 0 : 11 - resto;
    };

    const primeiro = calcularDigito(
        numeros.substring(0, 12),
        [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    );

    const segundo = calcularDigito(
        numeros.substring(0, 12) + primeiro,
        [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    );

    return numeros === numeros.substring(0, 12) + primeiro + segundo;
}

// LISTAR TRANSPORTADORAS
router.get('/', async (req, res) => {
    try {
        const resultado = await pool.query(`
            SELECT *
            FROM transportadora
            ORDER BY razao_social ASC
        `);

        res.json(resultado.rows);

    } catch (error) {
        console.error('Erro ao listar transportadoras:', error);
        res.status(500).json({
            mensagem: 'Erro ao consultar transportadoras.'
        });
    }
});

// CONSULTAR UMA TRANSPORTADORA
router.get('/:id', async (req, res) => {
    try {
        const { id } = req.params;

        if (!/^\d+$/.test(id)) {
            return res.status(400).json({
                mensagem: 'ID inválido.'
            });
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

        res.json(resultado.rows[0]);

    } catch (error) {
        console.error('Erro ao consultar transportadora:', error);
        res.status(500).json({
            mensagem: 'Erro ao consultar transportadora.'
        });
    }
});

// CADASTRAR TRANSPORTADORA
router.post('/', async (req, res) => {
    try {
        const {
            razao_social,
            nome_fantasia,
            cnpj,
            telefone,
            email,
            cep,
            endereco,
            numero,
            bairro,
            cidade,
            estado
        } = req.body;

        if (!razao_social || !cnpj) {
            return res.status(400).json({
                mensagem: 'Razão social e CNPJ são obrigatórios.'
            });
        }

        const cnpjLimpo = limparCnpj(cnpj);

        if (!validarCnpj(cnpjLimpo)) {
            return res.status(400).json({
                mensagem: 'CNPJ inválido.'
            });
        }

        if (estado && !/^[A-Za-z]{2}$/.test(estado)) {
            return res.status(400).json({
                mensagem: 'Informe uma UF válida com duas letras.'
            });
        }

        const resultado = await pool.query(
            `INSERT INTO transportadora (
                razao_social,
                nome_fantasia,
                cnpj,
                telefone,
                email,
                cep,
                endereco,
                numero,
                bairro,
                cidade,
                estado
            ) VALUES (
                $1, $2, $3, $4, $5, $6,
                $7, $8, $9, $10, $11
            )
            RETURNING *`,
            [
                razao_social.trim(),
                nome_fantasia || null,
                cnpjLimpo,
                telefone || null,
                email || null,
                cep || null,
                endereco || null,
                numero || null,
                bairro || null,
                cidade || null,
                estado ? estado.toUpperCase() : null
            ]
        );

        res.status(201).json({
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
        res.status(500).json({
            mensagem: 'Erro ao cadastrar transportadora.'
        });
    }
});

// EDITAR TRANSPORTADORA
router.put('/:id', async (req, res) => {
    try {
        const { id } = req.params;

        if (!/^\d+$/.test(id)) {
            return res.status(400).json({
                mensagem: 'ID inválido.'
            });
        }

        const {
            razao_social,
            nome_fantasia,
            cnpj,
            telefone,
            email,
            cep,
            endereco,
            numero,
            bairro,
            cidade,
            estado
        } = req.body;

        if (!razao_social || !cnpj) {
            return res.status(400).json({
                mensagem: 'Razão social e CNPJ são obrigatórios.'
            });
        }

        const cnpjLimpo = limparCnpj(cnpj);

        if (!validarCnpj(cnpjLimpo)) {
            return res.status(400).json({
                mensagem: 'CNPJ inválido.'
            });
        }

        if (estado && !/^[A-Za-z]{2}$/.test(estado)) {
            return res.status(400).json({
                mensagem: 'Informe uma UF válida com duas letras.'
            });
        }

        const resultado = await pool.query(
            `UPDATE transportadora SET
                razao_social = $1,
                nome_fantasia = $2,
                cnpj = $3,
                telefone = $4,
                email = $5,
                cep = $6,
                endereco = $7,
                numero = $8,
                bairro = $9,
                cidade = $10,
                estado = $11,
                atualizado_em = CURRENT_TIMESTAMP
            WHERE id = $12
            RETURNING *`,
            [
                razao_social.trim(),
                nome_fantasia || null,
                cnpjLimpo,
                telefone || null,
                email || null,
                cep || null,
                endereco || null,
                numero || null,
                bairro || null,
                cidade || null,
                estado ? estado.toUpperCase() : null,
                id
            ]
        );

        if (resultado.rows.length === 0) {
            return res.status(404).json({
                mensagem: 'Transportadora não encontrada.'
            });
        }

        res.json({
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
        res.status(500).json({
            mensagem: 'Erro ao atualizar transportadora.'
        });
    }
});

// ATIVAR OU DESATIVAR TRANSPORTADORA
router.patch('/:id/status', async (req, res) => {
    try {
        const { id } = req.params;
        const { ativo } = req.body;

        if (!/^\d+$/.test(id)) {
            return res.status(400).json({
                mensagem: 'ID inválido.'
            });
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

        res.json({
            mensagem: ativo
                ? 'Transportadora ativada com sucesso.'
                : 'Transportadora desativada com sucesso.',
            transportadora: resultado.rows[0]
        });

    } catch (error) {
        console.error('Erro ao alterar status:', error);
        res.status(500).json({
            mensagem: 'Erro ao alterar status da transportadora.'
        });
    }
});

module.exports = router;
