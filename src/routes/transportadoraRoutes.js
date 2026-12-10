
const express = require('express');
const { autenticar, permitirPerfis } = require('../middlewares/auth');
const transportadoraController = require('../controllers/transportadoraController');

const router = express.Router();

// Todas as rotas exigem ADMIN_SUPER
router.use(autenticar, permitirPerfis('ADMIN_SUPER'));

router.get('/', transportadoraController.listar);
router.get('/busca', transportadoraController.pesquisar);
router.get('/:id', transportadoraController.buscar);
router.post('/', transportadoraController.criar);
router.put('/:id', transportadoraController.atualizar);
router.patch('/:id/status', transportadoraController.alterarStatus);

module.exports = router;