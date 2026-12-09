const express = require('express');
const router = express.Router();
const {
  createOrUpdateProfile,
  getMyProfile,
  toggleAvailability,
  getTransporterById,
  listTransporters
} = require('../controllers/transporterController');
const { protect, authorize } = require('../middleware/authMiddleware');

// Authenticated routes
router.use(protect);

router.get('/', listTransporters);
router.post('/profile', authorize('transporter', 'admin'), createOrUpdateProfile);
router.put('/profile', authorize('transporter', 'admin'), createOrUpdateProfile);
router.get('/profile', authorize('transporter', 'admin'), getMyProfile);
router.patch('/availability', authorize('transporter', 'admin'), toggleAvailability);
router.get('/:userId', getTransporterById);

module.exports = router;
