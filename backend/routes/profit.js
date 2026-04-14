// routes/profit.js
const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/profitController');

router.get('/report', ctrl.report);

module.exports = router;
