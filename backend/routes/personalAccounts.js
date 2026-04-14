// routes/personalAccounts.js
const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/personalAccountsController');

// Specific routes MUST come before /:id to avoid param collision
router.get('/',               ctrl.list);
router.post('/',              ctrl.add);
router.post('/deposit',       ctrl.deposit);
router.post('/withdraw',      ctrl.withdraw);

router.get('/:id',            ctrl.getById);
router.get('/:id/statement',  ctrl.getStatement);
router.put('/:id',            ctrl.update);
router.delete('/:id',         ctrl.remove);

module.exports = router;
