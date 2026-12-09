const QRCode = require('qrcode');

const PASS_CATALOG = {
  bus: {
    monthly: {
      label: 'Monthly Pass',
      price: 270,
      durationDays: 30
    },
    unlimited: {
      label: 'Unlimited Travel',
      price: 1000,
      durationDays: 30
    }
  },
  train: {
    monthly: {
      label: 'Monthly Pass',
      price: 185,
      durationDays: 30
    },
    '3months': {
      label: '3 Months Pass',
      price: 500,
      durationDays: 90
    }
  }
};

const VALID_BOARDING_POINTS = ['Chennai Central'];

const VALID_DESTINATIONS = {
  bus: ['Koyambedu', 'Anna Nagar', 'Avadi'],
  train: ['Tiruvallur', 'Arakkonam Junction', 'Tiruttani']
};

function isRazorpayConfigured() {
  return Boolean(
    process.env.RAZORPAY_KEY_ID &&
      process.env.RAZORPAY_KEY_ID.trim() &&
      process.env.RAZORPAY_KEY_SECRET &&
      process.env.RAZORPAY_KEY_SECRET.trim()
  );
}

function getPlanDetails(transportType, passPlan) {
  const transportCatalog = PASS_CATALOG[transportType];
  if (!transportCatalog) return null;
  return transportCatalog[passPlan] || null;
}

/**
 * Builds non-sensitive QR payload containing only pass reference and verification state.
 */
function buildQrPayload(pass) {
  return JSON.stringify({
    appId: pass.applicationId,
    transport: pass.transportType,
    plan: pass.passPlan,
    status: pass.applicationStatus,
    payment: pass.paymentStatus,
    mode: pass.paymentMode
  });
}

/**
 * Generates a standard ISO/IEC 18004 QR code SVG using the qrcode library.
 */
async function generateQrSvg(payload) {
  return QRCode.toString(payload, {
    type: 'svg',
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#1a0a14',
      light: '#ffffff'
    }
  });
}

/**
 * Serializes a Pass document for its owner without exposing sensitive internals.
 */
async function serializePassForOwner(pass) {
  const planInfo = getPlanDetails(pass.transportType, pass.passPlan);
  const qrData = buildQrPayload(pass);
  const qrSvg = await generateQrSvg(qrData);
  return {
    id: pass._id,
    applicationId: pass.applicationId,
    passengerName: pass.passengerName,
    age: pass.age,
    gender: pass.gender,
    aadhaarMasked: pass.aadhaarMasked,
    mobile: pass.mobile,
    transportType: pass.transportType,
    passPlan: pass.passPlan,
    passPlanLabel: planInfo ? planInfo.label : pass.passPlan,
    boardingPoint: pass.boardingPoint,
    destination: pass.destination,
    amount: pass.amount,
    paymentStatus: pass.paymentStatus,
    paymentMode: pass.paymentMode,
    paymentMethod: pass.paymentMethod,
    applicationStatus: pass.applicationStatus,
    validFrom: pass.validFrom,
    validUntil: pass.validUntil,
    createdAt: pass.createdAt,
    qrData,
    qrSvg
  };
}

module.exports = {
  PASS_CATALOG,
  VALID_BOARDING_POINTS,
  VALID_DESTINATIONS,
  isRazorpayConfigured,
  getPlanDetails,
  buildQrPayload,
  generateQrSvg,
  serializePassForOwner
};
