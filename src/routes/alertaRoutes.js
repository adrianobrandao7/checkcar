const express = require('express');
const { autenticar, permitirPerfis } = require('../middlewares/auth');
const alertaController = require('../controllers/alertaController');

const router = express.Router();

// Todas as rotas exigem ADMIN_SUPER
router.use(autenticar, permitirPerfis('ADMIN_SUPER'));

router.get('/', alertaController.listar);
router.get('/resumo', alertaController.resumo);
router.get('/busca', alertaController.pesquisar);
router.post('/gerar', alertaController.gerar);
router.post('/marcar-todos-lidos', alertaController.marcarTodosLidos);
router.patch('/:id/lido', alertaController.marcarLido);

module.exports = router;