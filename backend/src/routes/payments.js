const crypto = require('crypto');
const express = require('express');
const Pass = require('../models/Pass');
const { protect } = require('../middleware/auth');
const { isRazorpayConfigured, serializePassForOwner } = require('../utils/passConfig');

const router = express.Router();

const ALLOWED_DEMO_METHODS = ['gpay', 'paytm', 'phonepe'];

function safeTimingEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// GET /api/payments/config
router.get('/config', protect, (req, res) => {
  const configured = isRazorpayConfigured();
  res.json({
    demoMode: !configured,
    gateway: configured ? 'razorpay' : 'demo',
    keyId: configured ? process.env.RAZORPAY_KEY_ID : null
  });
});

// POST /api/payments/create-order
router.post('/create-order', protect, async (req, res, next) => {
  try {
    const applicationId = String(req.body.applicationId || '').trim().toUpperCase();
    const paymentMethod =
      typeof req.body.paymentMethod === 'string'
        ? req.body.paymentMethod.trim().toLowerCase()
        : 'none';

    if (!applicationId) {
      return res.status(400).json({ message: 'Application ID is required' });
    }

    const pass = await Pass.findOne({ applicationId });
    if (!pass) {
      return res.status(404).json({ message: 'Application not found' });
    }

    if (pass.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'You are not authorized to pay for this application' });
    }

    if (pass.paymentStatus === 'completed') {
      return res.status(400).json({ message: 'Payment has already been completed for this application' });
    }

    // If Razorpay is NOT configured, run in honest DEMO MODE
    if (!isRazorpayConfigured()) {
      if (ALLOWED_DEMO_METHODS.includes(paymentMethod)) {
        pass.paymentMethod = paymentMethod;
      }
      pass.paymentMode = 'demo';
      pass.paymentStatus = 'pending';
      pass.applicationStatus = 'pending';
      await pass.save();

      return res.json({
        demoMode: true,
        message:
          'DEMO MODE: No real payment gateway is configured. Application saved with pending payment status and no money was transferred.',
        pass: await serializePassForOwner(pass)
      });
    }

    // Live Razorpay Order creation via official REST API
    const authToken = Buffer.from(
      `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
    ).toString('base64');

    const orderRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        amount: pass.amount * 100,
        currency: 'INR',
        receipt: pass.applicationId,
        notes: {
          applicationId: pass.applicationId,
          userId: req.user._id.toString(),
          transportType: pass.transportType,
          passPlan: pass.passPlan
        }
      })
    });

    const orderData = await orderRes.json();
    if (!orderRes.ok) {
      return res.status(502).json({
        message: orderData?.error?.description || 'Failed to create Razorpay order'
      });
    }

    pass.paymentMode = 'razorpay';
    pass.paymentMethod = 'razorpay';
    pass.razorpayOrderId = orderData.id;
    await pass.save();

    res.json({
      demoMode: false,
      keyId: process.env.RAZORPAY_KEY_ID,
      orderId: orderData.id,
      amount: orderData.amount,
      currency: orderData.currency,
      pass: await serializePassForOwner(pass)
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/payments/verify (verifies Razorpay payment signature)
router.post('/verify', protect, async (req, res, next) => {
  try {
    if (!isRazorpayConfigured()) {
      return res.status(400).json({
        demoMode: true,
        message:
          'Payment verification is disabled in DEMO MODE because Razorpay keys are not configured.'
      });
    }

    const {
      applicationId,
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: razorpayPaymentId,
      razorpay_signature: razorpaySignature
    } = req.body;

    if (!applicationId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return res.status(400).json({ message: 'Missing required payment verification fields' });
    }

    const pass = await Pass.findOne({
      applicationId: String(applicationId).trim().toUpperCase()
    });

    if (!pass) {
      return res.status(404).json({ message: 'Application not found' });
    }

    if (pass.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to verify this payment' });
    }

    if (pass.razorpayOrderId !== razorpayOrderId) {
      return res.status(400).json({ message: 'Order ID mismatch' });
    }

    const expectedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');

    if (!safeTimingEqual(expectedSignature, razorpaySignature)) {
      pass.paymentStatus = 'failed';
      await pass.save();
      return res.status(400).json({ message: 'Invalid payment signature' });
    }

    pass.paymentStatus = 'completed';
    pass.razorpayPaymentId = razorpayPaymentId;
    if (pass.applicationStatus === 'pending') {
      pass.applicationStatus = 'verified';
    }
    await pass.save();

    res.json({
      message: 'Payment verified successfully',
      pass: await serializePassForOwner(pass)
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/payments/webhook (raw body mounted in server.js before express.json)
async function handleRazorpayWebhook(req, res, next) {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!webhookSecret) {
      return res.status(503).json({ message: 'Webhook secret not configured' });
    }

    const signature = req.headers['x-razorpay-signature'];
    if (!signature) {
      return res.status(400).json({ message: 'Missing webhook signature' });
    }

    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body));
    const expectedSignature = crypto
      .createHmac('sha256', webhookSecret)
      .update(rawBody)
      .digest('hex');

    if (!safeTimingEqual(expectedSignature, signature)) {
      return res.status(400).json({ message: 'Invalid webhook signature' });
    }

    const event = JSON.parse(rawBody.toString('utf8'));
    const paymentEntity = event?.payload?.payment?.entity;
    const orderId = paymentEntity?.order_id;

    if (orderId) {
      const pass = await Pass.findOne({ razorpayOrderId: orderId });
      if (pass) {
        if (event.event === 'payment.captured' || event.event === 'order.paid') {
          pass.paymentStatus = 'completed';
          pass.razorpayPaymentId = paymentEntity.id || pass.razorpayPaymentId;
          if (pass.applicationStatus === 'pending') {
            pass.applicationStatus = 'verified';
          }
          await pass.save();
        } else if (event.event === 'payment.failed') {
          if (pass.paymentStatus !== 'completed') {
            pass.paymentStatus = 'failed';
            await pass.save();
          }
        }
      }
    }

    res.json({ received: true });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  router,
  handleRazorpayWebhook
};
