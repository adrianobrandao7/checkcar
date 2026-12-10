const express = require('express');
const { autenticar, permitirPerfis } = require('../middlewares/auth');
const painelController = require('../controllers/painelController');

const router = express.Router();

// Todas as rotas exigem ADMIN_SUPER
router.use(autenticar, permitirPerfis('ADMIN_SUPER'));

router.get('/', painelController.resumo);

module.exports = router;
