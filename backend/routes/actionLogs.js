const express = require('express');
const router = express.Router();
const actionLogsController = require('../controllers/actionLogsController');

router.get('/last', actionLogsController.getLast);
router.post('/undo', actionLogsController.undo);

module.exports = router;
