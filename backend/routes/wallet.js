// routes/wallet.js
const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/walletController');

router.get('/',             ctrl.list);
router.get('/statement',    ctrl.getStatement);
router.get('/transactions', ctrl.getTransactions);
router.post('/adjust',      ctrl.adjust);

module.exports = router;
