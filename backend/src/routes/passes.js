const crypto = require('crypto');
const express = require('express');
const Pass = require('../models/Pass');
const { protect, authorize } = require('../middleware/auth');
const {
  VALID_BOARDING_POINTS,
  VALID_DESTINATIONS,
  isRazorpayConfigured,
  getPlanDetails,
  buildQrPayload,
  generateQrSvg,
  serializePassForOwner
} = require('../utils/passConfig');

const router = express.Router();

const MOBILE_REGEX = /^\d{10}$/;
const AADHAAR_REGEX = /^\d{12}$/;
const ALLOWED_STATUSES = ['pending', 'verified', 'approved', 'rejected', 'active', 'expired'];

function generateApplicationId(transportType) {
  const prefix = transportType === 'bus' ? 'BP' : 'TP';
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${year}-${suffix}`;
}

// POST /api/passes/apply
router.post('/apply', protect, async (req, res, next) => {
  try {
    const passengerName =
      typeof req.body.passengerName === 'string' ? req.body.passengerName.trim() : '';
    const age = Number(req.body.age);
    const gender =
      typeof req.body.gender === 'string' ? req.body.gender.trim().toLowerCase() : '';
    const rawAadhaar = String(req.body.aadhaarNumber || req.body.aadhar || '').replace(/\D/g, '');
    const rawMobile = String(req.body.mobile || '').replace(/\D/g, '');
    const mobile =
      rawMobile.length === 12 && rawMobile.startsWith('91') ? rawMobile.slice(2) : rawMobile;
    const transportType =
      typeof req.body.transportType === 'string' ? req.body.transportType.trim().toLowerCase() : '';
    const passPlan =
      typeof req.body.passPlan === 'string' ? req.body.passPlan.trim().toLowerCase() : '';
    const boardingPoint =
      typeof req.body.boardingPoint === 'string' ? req.body.boardingPoint.trim() : '';
    const destination =
      typeof req.body.destination === 'string' ? req.body.destination.trim() : '';

    if (!passengerName || passengerName.length < 2 || passengerName.length > 100) {
      return res.status(400).json({ message: 'Passenger name must be between 2 and 100 characters' });
    }

    if (!Number.isInteger(age) || age < 1 || age > 120) {
      return res.status(400).json({ message: 'Age must be a valid whole number between 1 and 120' });
    }

    if (!['male', 'female', 'other'].includes(gender)) {
      return res.status(400).json({ message: 'Gender must be male, female, or other' });
    }

    if (!AADHAAR_REGEX.test(rawAadhaar)) {
      return res.status(400).json({ message: 'Aadhaar number must be exactly 12 digits' });
    }

    if (!MOBILE_REGEX.test(mobile)) {
      return res.status(400).json({ message: 'Mobile number must be exactly 10 digits' });
    }

    if (!['bus', 'train'].includes(transportType)) {
      return res.status(400).json({ message: 'Transport type must be bus or train' });
    }

    const planDetails = getPlanDetails(transportType, passPlan);
    if (!planDetails) {
      return res.status(400).json({
        message: `Invalid pass plan '${passPlan}' for ${transportType} transport`
      });
    }

    if (!VALID_BOARDING_POINTS.includes(boardingPoint)) {
      return res.status(400).json({ message: 'Please select a valid boarding point' });
    }

    const allowedDestinations = VALID_DESTINATIONS[transportType] || [];
    if (!allowedDestinations.includes(destination)) {
      return res.status(400).json({
        message: `Please select a valid destination for ${transportType} pass`
      });
    }

    if (boardingPoint === destination) {
      return res.status(400).json({ message: 'Boarding point and destination cannot be the same' });
    }

    const aadhaarLast4 = rawAadhaar.slice(-4);
    const aadhaarMasked = `XXXX XXXX ${aadhaarLast4}`;

    // Prevent accidental rapid duplicate submissions (within 15 seconds)
    const fifteenSecondsAgo = new Date(Date.now() - 15 * 1000);
    const recentDuplicate = await Pass.findOne({
      user: req.user._id,
      passengerName,
      aadhaarLast4,
      transportType,
      passPlan,
      boardingPoint,
      destination,
      createdAt: { $gte: fifteenSecondsAgo }
    });

    if (recentDuplicate) {
      return res.status(409).json({
        message: 'A duplicate application was just submitted. Please check My Passes.',
        applicationId: recentDuplicate.applicationId
      });
    }

    // Backend-calculated amount and validity dates
    const amount = planDetails.price;
    const validFrom = new Date();
    const validUntil = new Date(validFrom.getTime() + planDetails.durationDays * 24 * 60 * 60 * 1000);
    const paymentMode = isRazorpayConfigured() ? 'razorpay' : 'demo';

    let savedPass = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const applicationId = generateApplicationId(transportType);
        const pass = new Pass({
          applicationId,
          user: req.user._id,
          passengerName,
          age,
          gender,
          aadhaarLast4,
          aadhaarMasked,
          mobile,
          transportType,
          passPlan,
          boardingPoint,
          destination,
          amount,
          paymentStatus: 'pending',
          paymentMode,
          paymentMethod: 'none',
          applicationStatus: 'pending',
          validFrom,
          validUntil
        });

        savedPass = await pass.save();
        break;
      } catch (err) {
        if (err.code === 11000 && attempt < 4) continue;
        throw err;
      }
    }

    const sanitized = await serializePassForOwner(savedPass);

    res.status(201).json({
      message: 'Pass application submitted successfully',
      applicationId: sanitized.applicationId,
      applicationStatus: sanitized.applicationStatus,
      paymentStatus: sanitized.paymentStatus,
      paymentMode: sanitized.paymentMode,
      amount: sanitized.amount,
      pass: sanitized
    });
  } catch (error) {
    if (error.name === 'ValidationError') {
      const firstError = Object.values(error.errors)[0];
      return res.status(400).json({ message: firstError ? firstError.message : 'Invalid pass application data' });
    }
    next(error);
  }
});

// GET /api/passes/my-passes (authenticated user's own passes only)
router.get('/my-passes', protect, async (req, res, next) => {
  try {
    const passes = await Pass.find({ user: req.user._id }).sort({ createdAt: -1 });
    const sanitizedPasses = await Promise.all(passes.map(serializePassForOwner));
    res.json({
      count: sanitizedPasses.length,
      passes: sanitizedPasses
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/passes/track/:applicationId (public tracking without sensitive PII)
router.get('/track/:applicationId', async (req, res, next) => {
  try {
    const applicationId = String(req.params.applicationId || '').trim().toUpperCase();
    if (!/^(BP|TP|CTP)-\d{4}-[A-Z0-9]{4,10}$/.test(applicationId)) {
      return res.status(400).json({ message: 'Please enter a valid Application ID (e.g. BP-2026-A1B2C3)' });
    }

    const pass = await Pass.findOne({ applicationId });
    if (!pass) {
      return res.status(404).json({ message: 'Application not found' });
    }

    const planInfo = getPlanDetails(pass.transportType, pass.passPlan);
    const qrData = buildQrPayload(pass);
    const qrSvg = await generateQrSvg(qrData);

    res.json({
      applicationId: pass.applicationId,
      passengerName: pass.passengerName,
      transportType: pass.transportType,
      passPlan: pass.passPlan,
      passPlanLabel: planInfo ? planInfo.label : pass.passPlan,
      boardingPoint: pass.boardingPoint,
      destination: pass.destination,
      appliedDate: pass.createdAt,
      amount: pass.amount,
      applicationStatus: pass.applicationStatus,
      paymentStatus: pass.paymentStatus,
      paymentMode: pass.paymentMode,
      validFrom: pass.validFrom,
      validUntil: pass.validUntil,
      qrData,
      qrSvg
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/passes/:applicationId (owner or admin full view)
router.get('/:applicationId', protect, async (req, res, next) => {
  try {
    const applicationId = String(req.params.applicationId || '').trim().toUpperCase();
    const pass = await Pass.findOne({ applicationId });
    if (!pass) {
      return res.status(404).json({ message: 'Application not found' });
    }

    if (pass.user.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'You are not authorized to view this application' });
    }

    res.json({ pass: await serializePassForOwner(pass) });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/passes/:applicationId/status (admin only)
router.patch('/:applicationId/status', protect, authorize('admin'), async (req, res, next) => {
  try {
    const applicationId = String(req.params.applicationId || '').trim().toUpperCase();
    const nextStatus =
      typeof req.body.applicationStatus === 'string'
        ? req.body.applicationStatus.trim().toLowerCase()
        : '';

    if (!ALLOWED_STATUSES.includes(nextStatus)) {
      return res.status(400).json({
        message: `Invalid status. Allowed values: ${ALLOWED_STATUSES.join(', ')}`
      });
    }

    const pass = await Pass.findOne({ applicationId });
    if (!pass) {
      return res.status(404).json({ message: 'Application not found' });
    }

    pass.applicationStatus = nextStatus;
    await pass.save();

    res.json({
      message: 'Application status updated',
      pass: await serializePassForOwner(pass)
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
