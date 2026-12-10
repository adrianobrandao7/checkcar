const express = require('express');
const { autenticar, permitirPerfis } = require('../middlewares/auth');
const vistoriaController = require('../controllers/vistoriaController');

const router = express.Router();

// Todas as rotas exigem ADMIN_SUPER
router.use(autenticar, permitirPerfis('ADMIN_SUPER'));

router.get('/', vistoriaController.listar);
router.get('/busca', vistoriaController.pesquisar);
router.get('/:id', vistoriaController.buscar);
router.post('/', vistoriaController.criar);
router.put('/:id', vistoriaController.atualizar);
router.delete('/:id', vistoriaController.excluir);

module.exports = router;