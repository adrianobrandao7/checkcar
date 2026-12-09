const jwt = require('jsonwebtoken');

// Nome do cookie que guarda o token de login
const COOKIE_TOKEN = 'checkcar_token';

// Lê um cookie do cabeçalho da requisição (sem pacote extra)
function lerCookie(req, nome) {
    const cabecalho = req.headers.cookie;

    if (!cabecalho) {
        return null;
    }

    for (const parte of cabecalho.split(';')) {
        const indice = parte.indexOf('=');

        if (indice === -1) {
            continue;
        }

        if (parte.slice(0, indice).trim() === nome) {
            try {
                return decodeURIComponent(parte.slice(indice + 1).trim());
            } catch (error) {
                return null;
            }
        }
    }

    return null;
}

// Cabeçalho Authorization (testes e integrações) ou cookie (navegador)
function obterToken(req) {
    const authorization = req.headers.authorization;

    if (authorization && authorization.startsWith('Bearer ')) {
        return authorization.split(' ')[1];
    }

    return lerCookie(req, COOKIE_TOKEN);
}

function autenticar(req, res, next) {
    const token = obterToken(req);

    if (!token) {
        return res.status(401).json({
            mensagem: 'Token de acesso não informado.'
        });
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        req.usuario = decoded;

        next();
    } catch (error) {
        return res.status(401).json({
            mensagem: 'Token inválido ou expirado.'
        });
    }
}

function permitirPerfis(...perfis) {
    return (req, res, next) => {
        if (!req.usuario || !perfis.includes(req.usuario.perfil)) {
            return res.status(403).json({
                mensagem: 'Você não tem permissão para acessar este recurso.'
            });
        }

        next();
    };
}

module.exports = {
    COOKIE_TOKEN,
    autenticar,
    permitirPerfis
};