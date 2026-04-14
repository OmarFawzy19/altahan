// routes/expenses.js
const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/expensesController');

router.get('/',       ctrl.list);
router.get('/report', ctrl.report);
router.post('/',      ctrl.add);
router.delete('/:id', ctrl.remove);

module.exports = router;
