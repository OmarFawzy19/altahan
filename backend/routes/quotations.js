// routes/quotations.js
const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/quotationsController');

router.get('/',     ctrl.list);
router.post('/',    ctrl.add);
router.delete('/:id', ctrl.remove);

module.exports = router;
