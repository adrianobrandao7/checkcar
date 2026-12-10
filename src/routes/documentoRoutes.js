const express = require('express');
const { autenticar, permitirPerfis } = require('../middlewares/auth');
const { receberPdf } = require('../middlewares/upload');
const documentoController = require('../controllers/documentoController');

const router = express.Router();

// Todas as rotas exigem ADMIN_SUPER
router.use(autenticar, permitirPerfis('ADMIN_SUPER'));

router.get('/', documentoController.listar);
router.get('/resumo', documentoController.resumo);
router.get('/:id', documentoController.buscar);
router.get('/:id/arquivo', documentoController.baixar);
router.post('/', receberPdf, documentoController.criar);
router.put('/:id', receberPdf, documentoController.atualizar);
router.delete('/:id', documentoController.excluir);

module.exports = router;