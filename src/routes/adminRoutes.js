
const express = require('express');
const { autenticar, permitirPerfis } = require('../middlewares/auth');

const router = express.Router();

// Rota exclusiva do administrador
router.get(
    '/dashboard',
    autenticar,
    permitirPerfis('ADMIN_SUPER'),
    (req, res) => {
        res.json({
            mensagem: 'Acesso autorizado ao painel administrativo CHECKCAR.',
            usuario: req.usuario
        });
    }
);

module.exports = router;
