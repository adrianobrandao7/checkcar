const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { COOKIE_TOKEN } = require('../middlewares/auth');

// httpOnly: o JavaScript da página não consegue ler o token
// sameSite strict: o navegador não envia o cookie em requisições de outros sites
// secure: em produção o cookie só trafega por HTTPS
function opcoesCookie() {
    return {
        httpOnly: true,
        sameSite: 'strict',
        secure: process.env.NODE_ENV === 'production'
    };
}

// POST /api/auth/login
async function login(req, res) {
    try {
        const { email, senha } = req.body || {};

        // Validar os campos
        if (!email || !senha) {
            return res.status(400).json({
                mensagem: 'Informe o e-mail e a senha.'
            });
        }

        // Buscar usuário no banco
        const resultado = await pool.query(
            `SELECT id, nome, email, senha_hash, perfil, transportadora_id, ativo
             FROM usuario
             WHERE LOWER(email) = LOWER($1)
             LIMIT 1`,
            [String(email).trim()]
        );

        if (resultado.rows.length === 0) {
            return res.status(401).json({
                mensagem: 'E-mail ou senha inválidos.'
            });
        }

        const usuario = resultado.rows[0];

        // Comparar senha com hash (antes de qualquer outra informação)
        const senhaValida = await bcrypt.compare(String(senha), usuario.senha_hash);

        if (!senhaValida) {
            return res.status(401).json({
                mensagem: 'E-mail ou senha inválidos.'
            });
        }

        // Só depois da senha correta informa se o usuário está desativado
        if (!usuario.ativo) {
            return res.status(403).json({
                mensagem: 'Usuário desativado. Entre em contato com o administrador.'
            });
        }

        // Gerar token JWT
        const token = jwt.sign(
            {
                id: usuario.id,
                email: usuario.email,
                perfil: usuario.perfil,
                transportadora_id: usuario.transportadora_id
            },
            process.env.JWT_SECRET,
            {
                expiresIn: process.env.JWT_EXPIRES_IN || '8h'
            }
        );

        // O cookie dura o mesmo tempo que o token
        const { exp } = jwt.decode(token);

        res.cookie(COOKIE_TOKEN, token, {
            ...opcoesCookie(),
            maxAge: exp * 1000 - Date.now()
        });

        // Retornar dados sem expor o hash da senha
        return res.json({
            mensagem: 'Login realizado com sucesso.',
            token,
            usuario: {
                id: usuario.id,
                nome: usuario.nome,
                email: usuario.email,
                perfil: usuario.perfil,
                transportadora_id: usuario.transportadora_id
            }
        });

    } catch (error) {
        console.error('Erro no login:', error);

        return res.status(500).json({
            mensagem: 'Erro interno ao realizar login.'
        });
    }
}

// POST /api/auth/logout
function logout(req, res) {
    res.clearCookie(COOKIE_TOKEN, opcoesCookie());

    return res.json({
        mensagem: 'Sessão encerrada.'
    });
}

// GET /api/auth/me  (quem está logado)
async function me(req, res) {
    try {
        const resultado = await pool.query(
            `SELECT id, nome, email, perfil, transportadora_id, ativo
             FROM usuario
             WHERE id = $1`,
            [req.usuario.id]
        );

        const usuario = resultado.rows[0];

        // Usuário apagado ou desativado depois do login
        if (!usuario || !usuario.ativo) {
            res.clearCookie(COOKIE_TOKEN, opcoesCookie());

            return res.status(401).json({
                mensagem: 'Sessão inválida. Entre novamente.'
            });
        }

        return res.json({
            id: usuario.id,
            nome: usuario.nome,
            email: usuario.email,
            perfil: usuario.perfil,
            transportadora_id: usuario.transportadora_id
        });

    } catch (error) {
        console.error('Erro ao consultar usuário logado:', error);

        return res.status(500).json({
            mensagem: 'Erro ao consultar usuário.'
        });
    }
}

module.exports = {
    login,
    logout,
    me
};