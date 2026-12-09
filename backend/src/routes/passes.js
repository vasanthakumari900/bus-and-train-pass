const express = require('express');
const Pass = require('../models/Pass');

const router = express.Router();

// Prices
const prices = {
  bus: 500,
  train: 800,
  combo: 1000
};

// Discounts
const discounts = {
  general: 1,
  student: 0.5,
  senior: 0.6,
  disabled: 0.25
};

// Generate application ID
function generateApplicationId(passType) {
  const prefix = passType === 'bus' ? 'BP' : passType === 'train' ? 'TP' : 'CP';
  const year = new Date().getFullYear();
  const random = String(Math.floor(Math.random() * 1000000)).padStart(6, '0');
  return `${prefix}-${year}-${random}`;
}

// Apply for pass
router.post('/apply', async (req, res) => {
  try {
    const { name, email, phone, dob, address, passType, duration, category, idType, idNumber } = req.body;

    // Calculate amount
    const basePrice = prices[passType] || 500;
    const discount = discounts[category] || 1;
    const amount = basePrice * parseInt(duration) * discount;

    // Generate application ID
    const applicationId = generateApplicationId(passType);

    // Create pass application
    const pass = new Pass({
      applicationId,
      name,
      email,
      phone,
      dob,
      address,
      passType,
      duration: parseInt(duration),
      category,
      idType,
      idNumber,
      amount,
      status: 'pending'
    });

    await pass.save();

    res.status(201).json({
      message: 'Application submitted successfully',
      applicationId,
      amount
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Track application
router.get('/track/:applicationId', async (req, res) => {
  try {
    const pass = await Pass.findOne({ applicationId: req.params.applicationId });

    if (!pass) {
      return res.status(404).json({ message: 'Application not found' });
    }

    res.json({
      applicationId: pass.applicationId,
      status: pass.status,
      passType: pass.passType,
      appliedDate: pass.createdAt,
      amount: pass.amount
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Get user's passes
router.get('/my-passes', async (req, res) => {
  try {
    const passes = await Pass.find({ email: req.query.email }).sort({ createdAt: -1 });
    res.json(passes);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

module.exports = router;

