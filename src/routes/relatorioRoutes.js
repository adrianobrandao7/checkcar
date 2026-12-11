const express = require('express');
const { autenticar, permitirPerfis } = require('../middlewares/auth');
const relatorioController = require('../controllers/relatorioController');

const router = express.Router();

// Admin e transportadora (a transportadora só enxerga a própria empresa)
router.use(autenticar, permitirPerfis('ADMIN_SUPER', 'TRANSPORTADORA'));

router.get('/', relatorioController.listar);
router.get('/pdf', relatorioController.pdf);

module.exports = router;