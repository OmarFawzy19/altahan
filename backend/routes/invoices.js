// routes/invoices.js
const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/invoicesController');

// IMPORTANT: specific paths must come BEFORE /:id to avoid param collision
router.post('/migrate-snapshots', ctrl.migrateSnapshots);
router.get('/next-number/:type', ctrl.getNextNumber);
router.get('/:id/details',       ctrl.getDetails);
router.get('/:id/return-summary', ctrl.getReturnSummary);
router.get('/:id/edit-info',      ctrl.getEditInfo);
router.put('/:id',                ctrl.update);

router.get('/',        ctrl.list);
router.post('/',       ctrl.add);
router.delete('/:id',  ctrl.remove);

module.exports = router;
