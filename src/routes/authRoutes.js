const express = require('express');
const { autenticar } = require('../middlewares/auth');
const authController = require('../controllers/authController');

const router = express.Router();

router.post('/login', authController.login);
router.post('/logout', authController.logout);
router.get('/me', autenticar, authController.me);

module.exports = router;