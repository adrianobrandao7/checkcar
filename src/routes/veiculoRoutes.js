const express = require('express');
const { autenticar, permitirPerfis } = require('../middlewares/auth');
const veiculoController = require('../controllers/veiculoController');

const router = express.Router();

// Todas as rotas exigem ADMIN_SUPER
router.use(autenticar, permitirPerfis('ADMIN_SUPER'));

router.get('/', veiculoController.listar);
router.get('/busca', veiculoController.pesquisar);
router.get('/:id', veiculoController.buscar);
router.post('/', veiculoController.criar);
router.put('/:id', veiculoController.atualizar);
router.patch('/:id/status', veiculoController.alterarStatus);
router.delete('/:id', veiculoController.excluir);

module.exports = router;