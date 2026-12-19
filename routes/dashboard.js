const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const { getDashboardData } = require('../utils/analytics');
const { greeting } = require('../utils/format');

const router = express.Router();

// GET /dashboard
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const data = await getDashboardData();

    res.render('dashboard/index', {
      title: 'Dashboard',
      activeNav: 'dashboard',
      data,
      greeting: greeting(),
      adminFirstName: req.admin.name.split(' ')[0],
    });
  })
);

module.exports = router;
