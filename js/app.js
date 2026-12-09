(() => {
  'use strict';

  // In-memory state only (never persist JWT tokens in localStorage/sessionStorage)
  let currentUser = null;
  let inMemoryToken = null;
  let selectedTransport = 'bus';
  let selectedPass = null;
  let selectedPayment = null;
  let currentPass = null;
  let cachedMyPasses = [];

  const DESTINATIONS = {
    bus: ['Koyambedu', 'Anna Nagar', 'Avadi'],
    train: ['Tiruvallur', 'Arakkonam Junction', 'Tiruttani']
  };

  const PROTECTED_PAGES = new Set(['bookingPage', 'paymentPage', 'ticketPage', 'myPassesPage']);

  const PAGE_HASH_MAP = {
    loginPage: '#login',
    bookingPage: '#book',
    paymentPage: '#payment',
    ticketPage: '#ticket',
    myPassesPage: '#my-passes',
    trackPage: '#track'
  };

  const HASH_PAGE_MAP = {
    '#login': 'loginPage',
    '#book': 'bookingPage',
    '#payment': 'paymentPage',
    '#ticket': 'ticketPage',
    '#my-passes': 'myPassesPage',
    '#track': 'trackPage'
  };

  // ---------- Helpers ----------
  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDate(value, withTime = false) {
    if (!value) return '-';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '-';
    return withTime ? d.toLocaleString('en-IN') : d.toLocaleDateString('en-IN');
  }

  function capitalize(str) {
    if (!str) return '-';
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  function formatStatusLabel(status) {
    if (!status) return '-';
    return capitalize(status);
  }

  function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const icons = {
      success: '✅',
      error: '❌',
      warning: '⚠️',
      info: 'ℹ️'
    };

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `<span>${icons[type] || icons.info}</span><span>${escapeHtml(message)}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(20px)';
      toast.style.transition = 'all 0.25s ease';
      setTimeout(() => toast.remove(), 250);
    }, 4200);
  }

  function setButtonLoading(button, isLoading, loadingLabel = 'Please wait...') {
    if (!button) return;
    if (isLoading) {
      if (!button.dataset.isLoading) {
        button.dataset.originalHtml = button.innerHTML;
        button.dataset.isLoading = 'true';
      }
      button.disabled = true;
      button.classList.add('btn-loading');
      button.innerHTML = `<span class="spinner"></span><span>${escapeHtml(loadingLabel)}</span>`;
    } else {
      button.disabled = false;
      button.classList.remove('btn-loading');
      delete button.dataset.isLoading;
      if (button.dataset.originalHtml) {
        button.innerHTML = button.dataset.originalHtml;
      }
    }
  }

  function renderSafeQrSvg(container, svgMarkup) {
    if (!container) return;
    container.innerHTML = '';
    if (!svgMarkup || typeof svgMarkup !== 'string') return;

    const parser = new DOMParser();
    const doc = parser.parseFromString(svgMarkup, 'image/svg+xml');
    const svgEl = doc.documentElement;
    if (svgEl && svgEl.nodeName.toLowerCase() === 'svg') {
      container.appendChild(document.importNode(svgEl, true));
    }
  }

  // ---------- Reusable Fetch Wrapper ----------
  async function apiRequest(endpoint, options = {}) {
    const { method = 'GET', body = null, skipAuthRedirect = false } = options;
    const url = `${API_CONFIG.BASE_URL}${endpoint}`;

    const headers = {
      Accept: 'application/json'
    };

    if (body !== null) {
      headers['Content-Type'] = 'application/json';
    }

    if (inMemoryToken) {
      headers.Authorization = `Bearer ${inMemoryToken}`;
    }

    let response;
    try {
      response = await fetch(url, {
        method,
        headers,
        credentials: 'include',
        body: body !== null ? JSON.stringify(body) : undefined
      });
    } catch (_networkError) {
      throw new Error('Network error: Unable to reach the server. Please check your connection.');
    }

    let data = {};
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      data = await response.json().catch(() => ({}));
    }

    if (!response.ok) {
      if (response.status === 401 && !skipAuthRedirect) {
        clearClientAuth();
        showPage('loginPage', false);
        showToast(data.message || 'Session expired. Please log in again.', 'warning');
      }
      const err = new Error(data.message || `Request failed (${response.status})`);
      err.status = response.status;
      err.data = data;
      throw err;
    }

    return data;
  }

  function clearClientAuth() {
    currentUser = null;
    inMemoryToken = null;
    currentPass = null;
    cachedMyPasses = [];
    selectedPayment = null;
    // Clean up any legacy insecure localStorage entry from older version
    try {
      localStorage.removeItem('user');
    } catch (_) {}
  }

  function updateNavbar(activePageId) {
    const navbar = document.getElementById('mainNavbar');
    const userNameEl = document.getElementById('userName');
    const backBtn = document.getElementById('navBackBtn');
    const logoutBtn = document.getElementById('navLogoutBtn');
    const loginBtn = document.getElementById('navLoginBtn');
    const authOnlyItems = document.querySelectorAll('.auth-only-nav');

    if (!navbar) return;

    if (activePageId === 'loginPage') {
      navbar.classList.add('hidden');
      return;
    }

    navbar.classList.remove('hidden');

    const isLoggedIn = Boolean(currentUser);
    authOnlyItems.forEach((el) => el.classList.toggle('hidden', !isLoggedIn));
    if (loginBtn) loginBtn.classList.toggle('hidden', isLoggedIn);
    if (logoutBtn) logoutBtn.classList.toggle('hidden', !isLoggedIn);

    if (isLoggedIn && userNameEl) {
      userNameEl.textContent = `Welcome, ${currentUser.name}`;
    }

    if (backBtn) {
      backBtn.classList.toggle('hidden', activePageId !== 'paymentPage');
    }

    document.querySelectorAll('.nav-link-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.page === activePageId);
    });
  }

  function showPage(pageId, updateHash = true) {
    if (PROTECTED_PAGES.has(pageId) && !currentUser) {
      pageId = 'loginPage';
      showToast('Please log in to access this page.', 'warning');
    }

    if ((pageId === 'paymentPage' || pageId === 'ticketPage') && !currentPass) {
      pageId = currentUser ? 'bookingPage' : 'loginPage';
    }

    document.querySelectorAll('.page').forEach((page) => page.classList.remove('active'));
    const target = document.getElementById(pageId);
    if (target) target.classList.add('active');

    updateNavbar(pageId);

    if (updateHash && PAGE_HASH_MAP[pageId]) {
      const nextHash = PAGE_HASH_MAP[pageId];
      if (window.location.hash !== nextHash) {
        history.replaceState(null, '', nextHash);
      }
    }

    window.scrollTo(0, 0);
  }

  function navigateTo(pageId) {
    if (PROTECTED_PAGES.has(pageId) && !currentUser) {
      showPage('loginPage');
      showToast('Please log in first.', 'warning');
      return;
    }

    showPage(pageId);

    if (pageId === 'myPassesPage') {
      loadMyPasses();
    }
  }

  function handleBrandClick() {
    navigateTo(currentUser ? 'bookingPage' : 'loginPage');
  }

  function goBack(pageId) {
    document.getElementById('otpSection').classList.add('hidden');
    document.getElementById('qrSection').classList.add('hidden');
    document.querySelectorAll('.payment-option').forEach((opt) => opt.classList.remove('selected'));
    document.querySelectorAll('.otp-input').forEach((input) => {
      input.value = '';
    });
    selectedPayment = null;
    showPage(pageId);
  }

  function showLogin() {
    document.getElementById('loginForm').classList.remove('hidden');
    document.getElementById('signupForm').classList.add('hidden');
  }

  function showSignup() {
    document.getElementById('loginForm').classList.add('hidden');
    document.getElementById('signupForm').classList.remove('hidden');
  }

  // ---------- Auth Handlers ----------
  async function handleSignup(event) {
    event.preventDefault();
    const btn = document.getElementById('signupSubmitBtn');
    const name = document.getElementById('signupName').value.trim();
    const email = document.getElementById('signupEmail').value.trim().toLowerCase();
    const phone = document.getElementById('signupPhone').value.replace(/\D/g, '');
    const password = document.getElementById('signupPassword').value;

    if (name.length < 2) {
      showToast('Please enter your full name (at least 2 characters).', 'error');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showToast('Please enter a valid email address.', 'error');
      return;
    }
    if (!/^\d{10}$/.test(phone)) {
      showToast('Phone number must be exactly 10 digits.', 'error');
      return;
    }
    if (!/^(?=.*[A-Za-z])(?=.*\d).{6,128}$/.test(password)) {
      showToast('Password must be at least 6 characters with 1 letter and 1 number.', 'error');
      return;
    }

    setButtonLoading(btn, true, 'Creating account...');
    try {
      const res = await apiRequest(API_CONFIG.ENDPOINTS.REGISTER, {
        method: 'POST',
        body: { name, email, phone, password },
        skipAuthRedirect: true
      });

      showToast(res.message || 'Registration successful! Please log in.', 'success');
      document.getElementById('signupForm').querySelector('form').reset();
      showLogin();
      document.getElementById('loginEmail').value = email;
      document.getElementById('loginPassword').focus();
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      setButtonLoading(btn, false);
    }
  }

  async function handleLogin(event) {
    event.preventDefault();
    const btn = document.getElementById('loginSubmitBtn');
    const email = document.getElementById('loginEmail').value.trim().toLowerCase();
    const password = document.getElementById('loginPassword').value;

    if (!email || !password) {
      showToast('Please enter your email and password.', 'error');
      return;
    }

    setButtonLoading(btn, true, 'Logging in...');
    try {
      const res = await apiRequest(API_CONFIG.ENDPOINTS.LOGIN, {
        method: 'POST',
        body: { email, password },
        skipAuthRedirect: true
      });

      currentUser = res.user;
      inMemoryToken = res.token || null;
      showToast(`Welcome back, ${currentUser.name}!`, 'success');
      showPage('bookingPage');
    } catch (error) {
      showToast(error.message || 'Invalid email or password', 'error');
    } finally {
      setButtonLoading(btn, false);
    }
  }

  async function logout() {
    try {
      await apiRequest(API_CONFIG.ENDPOINTS.LOGOUT, {
        method: 'POST',
        skipAuthRedirect: true
      });
    } catch (_) {
      // Clear client state even if network request fails
    }

    clearClientAuth();
    const loginEmail = document.getElementById('loginEmail');
    const loginPass = document.getElementById('loginPassword');
    if (loginEmail) loginEmail.value = '';
    if (loginPass) loginPass.value = '';
    showLogin();
    showPage('loginPage');
    showToast('You have been logged out.', 'info');
  }

  async function restoreSession() {
    const requestedHashPage = HASH_PAGE_MAP[window.location.hash];

    try {
      const res = await apiRequest(API_CONFIG.ENDPOINTS.ME, {
        method: 'GET',
        skipAuthRedirect: true
      });

      if (res && res.user) {
        currentUser = res.user;
        if (requestedHashPage === 'myPassesPage') {
          navigateTo('myPassesPage');
        } else if (requestedHashPage === 'trackPage') {
          navigateTo('trackPage');
        } else {
          showPage('bookingPage');
        }
        return;
      }
    } catch (_) {
      clearClientAuth();
    }

    if (requestedHashPage === 'trackPage') {
      showPage('trackPage', false);
    } else {
      showPage('loginPage', false);
    }
  }

  // ---------- Booking Flow ----------
  function selectTransport(type) {
    selectedTransport = type;
    selectedPass = null;
    document.getElementById('busBtn').classList.toggle('active', type === 'bus');
    document.getElementById('trainBtn').classList.toggle('active', type === 'train');
    document.querySelectorAll('.bus-option').forEach((el) => {
      el.classList.toggle('hidden', type !== 'bus');
      el.classList.remove('selected');
    });
    document.querySelectorAll('.train-option').forEach((el) => {
      el.classList.toggle('hidden', type !== 'train');
      el.classList.remove('selected');
    });

    const destSelect = document.getElementById('destination');
    destSelect.innerHTML = '<option value="" disabled selected>Select Destination</option>';
    (DESTINATIONS[type] || []).forEach((dest) => {
      const option = document.createElement('option');
      option.value = dest;
      option.textContent = dest;
      destSelect.appendChild(option);
    });
  }

  function formatAadhar(input) {
    let value = input.value.replace(/\D/g, '');
    if (value.length > 12) value = value.slice(0, 12);
    let formatted = '';
    for (let i = 0; i < value.length; i++) {
      if (i > 0 && i % 4 === 0) formatted += ' ';
      formatted += value[i];
    }
    input.value = formatted;
  }

  document.addEventListener('click', (e) => {
    const passOption = e.target.closest('.pass-option');
    if (passOption && !passOption.classList.contains('hidden')) {
      document.querySelectorAll('.pass-option:not(.hidden)').forEach((opt) => {
        opt.classList.remove('selected');
      });
      passOption.classList.add('selected');
      selectedPass = {
        type: passOption.dataset.type,
        price: parseInt(passOption.dataset.price, 10)
      };
    }
  });

  async function proceedToPayment(event) {
    event.preventDefault();
    if (!currentUser) {
      showPage('loginPage');
      showToast('Please log in to apply for a pass.', 'warning');
      return;
    }

    if (!selectedPass) {
      showToast('Please select a pass type.', 'error');
      return;
    }

    const passengerName = document.getElementById('passengerName').value.trim();
    const age = parseInt(document.getElementById('passengerAge').value, 10);
    const gender = document.getElementById('passengerGender').value;
    const aadhaarDigits = document.getElementById('passengerAadhar').value.replace(/\D/g, '');
    const mobile = document.getElementById('passengerMobile').value.replace(/\D/g, '');
    const boardingPoint = document.getElementById('boardingPoint').value;
    const destination = document.getElementById('destination').value;

    if (passengerName.length < 2) {
      showToast('Passenger name must be at least 2 characters.', 'error');
      return;
    }
    if (!Number.isInteger(age) || age < 1 || age > 120) {
      showToast('Please enter a valid age between 1 and 120.', 'error');
      return;
    }
    if (!gender || !boardingPoint || !destination) {
      showToast('Please fill all required fields.', 'error');
      return;
    }
    if (aadhaarDigits.length !== 12) {
      showToast('Please enter a valid 12-digit Aadhar number.', 'error');
      return;
    }
    if (mobile.length !== 10) {
      showToast('Please enter a valid 10-digit mobile number.', 'error');
      return;
    }

    const btn = document.getElementById('proceedPaymentBtn');
    setButtonLoading(btn, true, 'Submitting Application...');

    try {
      const res = await apiRequest(API_CONFIG.ENDPOINTS.APPLY_PASS, {
        method: 'POST',
        body: {
          passengerName,
          age,
          gender,
          aadhaarNumber: aadhaarDigits,
          mobile,
          transportType: selectedTransport,
          passPlan: selectedPass.type,
          boardingPoint,
          destination
        }
      });

      currentPass = res.pass;
      populatePaymentPage(currentPass);
      showToast(`Application ${currentPass.applicationId} saved!`, 'success');
      showPage('paymentPage');
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      setButtonLoading(btn, false);
    }
  }

  function populatePaymentPage(pass) {
    const isDemo = pass.paymentMode !== 'razorpay';
    document.getElementById('demoModeBanner').classList.toggle('hidden', !isDemo);
    document.getElementById('paymentModeTag').textContent = isDemo ? 'DEMO MODE' : 'RAZORPAY';

    document.getElementById('summaryAppId').textContent = pass.applicationId;
    document.getElementById('summaryPassType').textContent =
      `${pass.transportType.toUpperCase()} - ${pass.passPlanLabel}`;
    document.getElementById('summaryRoute').textContent = `${pass.boardingPoint} → ${pass.destination}`;
    document.getElementById('summaryPassenger').textContent =
      `${pass.passengerName} (${pass.age}/${pass.gender.charAt(0).toUpperCase()})`;
    document.getElementById('summaryMobile').textContent = pass.mobile;
    document.getElementById('summaryAadhar').textContent = pass.aadhaarMasked;
    document.getElementById('summaryAmount').textContent = `₹${pass.amount}`;

    document.getElementById('otpSection').classList.add('hidden');
    document.getElementById('qrSection').classList.add('hidden');
    document.querySelectorAll('.payment-option').forEach((opt) => opt.classList.remove('selected'));
    document.querySelectorAll('.otp-input').forEach((input) => {
      input.value = '';
    });
    selectedPayment = null;
  }

  // ---------- Payment Flow ----------
  function selectPayment(method, element) {
    selectedPayment = method;
    document.querySelectorAll('.payment-option').forEach((opt) => opt.classList.remove('selected'));
    if (element) element.classList.add('selected');

    document.getElementById('qrSection').classList.add('hidden');
    document.getElementById('otpSection').classList.remove('hidden');
    const firstOtp = document.querySelector('.otp-input[data-index="0"]');
    if (firstOtp) firstOtp.focus();
  }

  function setupOTPInputs() {
    const otpInputs = document.querySelectorAll('.otp-input');
    otpInputs.forEach((input, index) => {
      input.addEventListener('input', function () {
        this.value = this.value.replace(/[^0-9]/g, '');
        if (this.value.length === 1 && index < otpInputs.length - 1) {
          otpInputs[index + 1].focus();
        }
      });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Backspace' && this.value === '' && index > 0) {
          otpInputs[index - 1].focus();
        }
      });
      input.addEventListener('paste', function (e) {
        e.preventDefault();
        const pastedData = e.clipboardData.getData('text').replace(/[^0-9]/g, '').slice(0, 6);
        pastedData.split('').forEach((char, i) => {
          if (otpInputs[i]) otpInputs[i].value = char;
        });
      });
    });
  }

  function verifyOTP() {
    if (!currentPass) return;
    let otp = '';
    document.querySelectorAll('.otp-input').forEach((input) => {
      otp += input.value;
    });
    if (otp.length !== 6) {
      showToast('Please enter a 6-digit demo OTP to continue.', 'error');
      return;
    }

    document.getElementById('otpSection').classList.add('hidden');
    document.getElementById('qrSection').classList.remove('hidden');
    document.getElementById('qrPassType').textContent =
      `${currentPass.transportType.toUpperCase()} - ${currentPass.passPlanLabel}`;
    document.getElementById('qrAmount').textContent = `₹${currentPass.amount}`;

    const isDemo = currentPass.paymentMode !== 'razorpay';
    document.getElementById('qrSectionTitle').textContent = isDemo
      ? 'Demo Application Reference QR'
      : 'Proceed to Razorpay Checkout';
    document.getElementById('qrInstruction').textContent = isDemo
      ? 'DEMO MODE: This QR encodes your saved application reference only. No money will be transferred.'
      : 'Click below to complete verified payment via Razorpay.';
    document.getElementById('confirmPaymentBtn').textContent = isDemo
      ? 'Submit Demo Application'
      : 'Pay Securely with Razorpay';

    renderSafeQrSvg(document.getElementById('qrCode'), currentPass.qrSvg);
  }

  function resendOTP() {
    document.querySelectorAll('.otp-input').forEach((input) => {
      input.value = '';
    });
    const firstOtp = document.querySelector('.otp-input[data-index="0"]');
    if (firstOtp) firstOtp.focus();
    showToast('Demo OTP inputs reset.', 'info');
  }

  function loadRazorpayCheckoutScript() {
    return new Promise((resolve, reject) => {
      if (window.Razorpay) return resolve();
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = resolve;
      script.onerror = () => reject(new Error('Failed to load Razorpay Checkout'));
      document.head.appendChild(script);
    });
  }

  async function confirmPayment() {
    if (!currentPass) return;
    const btn = document.getElementById('confirmPaymentBtn');
    setButtonLoading(btn, true, 'Processing...');

    try {
      const orderRes = await apiRequest(API_CONFIG.ENDPOINTS.CREATE_ORDER, {
        method: 'POST',
        body: {
          applicationId: currentPass.applicationId,
          paymentMethod: selectedPayment || 'none'
        }
      });

      if (orderRes.demoMode) {
        currentPass = orderRes.pass;
        renderTicketPage(currentPass);
        showToast(
          'DEMO MODE: Application saved with Pending payment status. No real transaction occurred.',
          'warning'
        );
        showPage('ticketPage');
        return;
      }

      // Live Razorpay flow
      await loadRazorpayCheckoutScript();
      const options = {
        key: orderRes.keyId,
        amount: orderRes.amount,
        currency: orderRes.currency,
        name: 'Chennai Transit Pass',
        description: `${currentPass.transportType.toUpperCase()} - ${currentPass.passPlanLabel}`,
        order_id: orderRes.orderId,
        prefill: {
          name: currentPass.passengerName,
          contact: currentPass.mobile,
          email: currentUser?.email || ''
        },
        handler: async function (response) {
          try {
            const verifyRes = await apiRequest(API_CONFIG.ENDPOINTS.VERIFY_PAYMENT, {
              method: 'POST',
              body: {
                applicationId: currentPass.applicationId,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature
              }
            });
            currentPass = verifyRes.pass;
            renderTicketPage(currentPass);
            showToast('Payment verified successfully!', 'success');
            showPage('ticketPage');
          } catch (verifyErr) {
            showToast(verifyErr.message, 'error');
          }
        }
      };

      const rzp = new window.Razorpay(options);
      rzp.open();
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      setButtonLoading(btn, false);
    }
  }

  // ---------- Ticket / Pass Summary Rendering ----------
  function renderTicketPage(pass) {
    currentPass = pass;
    const isOfficiallyValid =
      pass.paymentStatus === 'completed' &&
      ['verified', 'approved', 'active'].includes(pass.applicationStatus);

    const statusIconEl = document.getElementById('ticketStatusIcon');
    const headingEl = document.getElementById('ticketHeading');
    const subheadingEl = document.getElementById('ticketSubheading');

    if (isOfficiallyValid) {
      statusIconEl.textContent = '✓';
      statusIconEl.classList.remove('pending-icon');
      headingEl.textContent = 'Payment Verified — Pass Ready';
      headingEl.style.color = 'var(--success)';
      subheadingEl.textContent = 'Your transit pass is verified and active.';
    } else {
      statusIconEl.textContent = '⏳';
      statusIconEl.classList.add('pending-icon');
      headingEl.textContent =
        pass.paymentMode === 'demo'
          ? 'Application Submitted (DEMO MODE)'
          : 'Application Saved — Payment Pending';
      headingEl.style.color = 'var(--gold)';
      subheadingEl.textContent =
        'Payment is pending verification — this is NOT an officially valid travel pass yet.';
    }

    const appBadge = document.getElementById('ticketAppStatusBadge');
    appBadge.textContent = `Application: ${formatStatusLabel(pass.applicationStatus)}`;
    appBadge.className = `status-pill status-${pass.applicationStatus}`;

    const payBadge = document.getElementById('ticketPayStatusBadge');
    payBadge.textContent =
      pass.paymentMode === 'demo' && pass.paymentStatus === 'pending'
        ? 'Payment: Pending (Demo Mode)'
        : `Payment: ${formatStatusLabel(pass.paymentStatus)}`;
    payBadge.className = `status-pill status-${pass.paymentStatus}`;

    document.getElementById('ticketIcon').textContent = pass.transportType === 'bus' ? '🚌' : '🚆';
    document.getElementById('ticketId').textContent = pass.applicationId;
    document.getElementById('ticketName').textContent = pass.passengerName;
    document.getElementById('ticketAgeGender').textContent = `${pass.age} / ${capitalize(pass.gender)}`;
    document.getElementById('ticketAadhar').textContent = pass.aadhaarMasked;
    document.getElementById('ticketMobile').textContent = pass.mobile;
    document.getElementById('ticketPassType').textContent = pass.passPlanLabel;
    document.getElementById('ticketTransport').textContent = capitalize(pass.transportType);
    document.getElementById('ticketFrom').textContent = pass.boardingPoint;
    document.getElementById('ticketTo').textContent = pass.destination;
    document.getElementById('ticketValidFrom').textContent = formatDate(pass.validFrom);
    document.getElementById('ticketValidUntil').textContent = formatDate(pass.validUntil);
    document.getElementById('ticketAmountLabel').textContent =
      pass.paymentStatus === 'completed' ? 'Amount Paid' : 'Amount Due (Pending)';
    document.getElementById('ticketAmount').textContent = `₹${pass.amount}`;
    document.getElementById('ticketDate').textContent = formatDate(pass.createdAt, true);
    document.getElementById('ticketValidityNotice').textContent = isOfficiallyValid
      ? 'Show this pass to the conductor/checker'
      : 'DEMO MODE / PENDING PAYMENT — Not valid for travel until verified';

    renderSafeQrSvg(document.getElementById('ticketQR'), pass.qrSvg);
  }

  function downloadTicket() {
    if (!currentPass) return;
    const isValid =
      currentPass.paymentStatus === 'completed' &&
      ['verified', 'approved', 'active'].includes(currentPass.applicationStatus);

    const lines = [
      '==============================================================',
      '                    CHENNAI TRANSIT PASS',
      '==============================================================',
      `Application ID     : ${currentPass.applicationId}`,
      `Application Status : ${formatStatusLabel(currentPass.applicationStatus)}`,
      `Payment Status     : ${formatStatusLabel(currentPass.paymentStatus)} (${currentPass.paymentMode.toUpperCase()})`,
      '--------------------------------------------------------------',
      'PASSENGER DETAILS',
      `Name               : ${currentPass.passengerName}`,
      `Age / Gender       : ${currentPass.age} / ${capitalize(currentPass.gender)}`,
      `Aadhar (Masked)    : ${currentPass.aadhaarMasked}`,
      `Mobile             : ${currentPass.mobile}`,
      '--------------------------------------------------------------',
      'PASS DETAILS',
      `Transport          : ${capitalize(currentPass.transportType)}`,
      `Pass Plan          : ${currentPass.passPlanLabel}`,
      `Route              : ${currentPass.boardingPoint} -> ${currentPass.destination}`,
      `Valid From         : ${formatDate(currentPass.validFrom)}`,
      `Valid Until        : ${formatDate(currentPass.validUntil)}`,
      `${currentPass.paymentStatus === 'completed' ? 'Amount Paid' : 'Amount Due (Pending)'}: ₹${currentPass.amount}`,
      '--------------------------------------------------------------',
      `Generated          : ${formatDate(currentPass.createdAt, true)}`,
      isValid
        ? 'Status Notice      : Verified travel pass.'
        : 'Status Notice      : DEMO / PENDING — Not valid for travel until payment is verified.',
      '=============================================================='
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Chennai_Transit_Pass_${currentPass.applicationId}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Application summary downloaded.', 'success');
  }

  function bookAnother() {
    document.getElementById('bookingForm').reset();
    selectedPass = null;
    selectedPayment = null;
    currentPass = null;
    document.querySelectorAll('.pass-option').forEach((opt) => opt.classList.remove('selected'));
    document.querySelectorAll('.payment-option').forEach((opt) => opt.classList.remove('selected'));
    document.getElementById('otpSection').classList.add('hidden');
    document.getElementById('qrSection').classList.add('hidden');
    document.querySelectorAll('.otp-input').forEach((input) => {
      input.value = '';
    });
    selectTransport('bus');
    showPage('bookingPage');
  }

  // ---------- My Passes ----------
  async function loadMyPasses() {
    const listEl = document.getElementById('myPassesList');
    const refreshBtn = document.getElementById('refreshPassesBtn');
    if (!listEl) return;

    listEl.innerHTML = '<div class="loading-state">Loading your pass applications...</div>';
    setButtonLoading(refreshBtn, true, 'Refreshing...');

    try {
      const res = await apiRequest(API_CONFIG.ENDPOINTS.MY_PASSES);
      cachedMyPasses = res.passes || [];

      if (cachedMyPasses.length === 0) {
        listEl.innerHTML = `
          <div class="empty-state">
            <h3>No Pass Applications Yet</h3>
            <p>Apply for a Bus or Train pass to view your booking history here.</p>
            <button type="button" class="btn-card-action primary" onclick="navigateTo('bookingPage')">Book Your First Pass</button>
          </div>
        `;
        return;
      }

      listEl.innerHTML = cachedMyPasses
        .map((pass) => {
          const icon = pass.transportType === 'bus' ? '🚌' : '🚆';
          const payLabel =
            pass.paymentMode === 'demo' && pass.paymentStatus === 'pending'
              ? 'Pending (Demo)'
              : formatStatusLabel(pass.paymentStatus);

          return `
            <div class="pass-history-card dark-surface">
              <div class="pass-card-top">
                <div class="pass-card-title">
                  <span class="pass-card-icon">${icon}</span>
                  <div>
                    <div class="pass-card-id">${escapeHtml(pass.applicationId)}</div>
                    <div class="pass-card-sub">${escapeHtml(capitalize(pass.transportType))} • ${escapeHtml(pass.passPlanLabel)}</div>
                  </div>
                </div>
                <div class="pass-card-badges">
                  <span class="status-pill status-${escapeHtml(pass.applicationStatus)}">Status: ${escapeHtml(formatStatusLabel(pass.applicationStatus))}</span>
                  <span class="status-pill status-${escapeHtml(pass.paymentStatus)}">Payment: ${escapeHtml(payLabel)}</span>
                </div>
              </div>

              <div class="pass-card-details">
                <div class="pass-detail-item">
                  <span class="pass-detail-label">Passenger</span>
                  <span class="pass-detail-value">${escapeHtml(pass.passengerName)}</span>
                </div>
                <div class="pass-detail-item">
                  <span class="pass-detail-label">Route</span>
                  <span class="pass-detail-value">${escapeHtml(pass.boardingPoint)} → ${escapeHtml(pass.destination)}</span>
                </div>
                <div class="pass-detail-item">
                  <span class="pass-detail-label">Amount</span>
                  <span class="pass-detail-value">₹${escapeHtml(pass.amount)}</span>
                </div>
                <div class="pass-detail-item">
                  <span class="pass-detail-label">Valid From</span>
                  <span class="pass-detail-value">${escapeHtml(formatDate(pass.validFrom))}</span>
                </div>
                <div class="pass-detail-item">
                  <span class="pass-detail-label">Valid Until</span>
                  <span class="pass-detail-value">${escapeHtml(formatDate(pass.validUntil))}</span>
                </div>
                <div class="pass-detail-item">
                  <span class="pass-detail-label">Applied On</span>
                  <span class="pass-detail-value">${escapeHtml(formatDate(pass.createdAt))}</span>
                </div>
              </div>

              <div class="pass-card-actions">
                <button type="button" class="btn-card-action primary" onclick="viewPassDetails('${escapeHtml(pass.applicationId)}')">View Details / QR</button>
                <button type="button" class="btn-card-action" onclick="quickTrack('${escapeHtml(pass.applicationId)}')">Track Status</button>
              </div>
            </div>
          `;
        })
        .join('');
    } catch (error) {
      listEl.innerHTML = `<div class="empty-state"><p>${escapeHtml(error.message)}</p></div>`;
      showToast(error.message, 'error');
    } finally {
      setButtonLoading(refreshBtn, false);
    }
  }

  function viewPassDetails(applicationId) {
    const pass = cachedMyPasses.find((p) => p.applicationId === applicationId);
    if (!pass) return;
    renderTicketPage(pass);
    showPage('ticketPage');
  }

  function quickTrack(applicationId) {
    showPage('trackPage');
    const input = document.getElementById('trackApplicationId');
    if (input) {
      input.value = applicationId;
      fetchTrackApplication(applicationId);
    }
  }

  // ---------- Application Tracking ----------
  async function handleTrackApplication(event) {
    event.preventDefault();
    const appId = document.getElementById('trackApplicationId').value.trim().toUpperCase();
    if (!appId) {
      showToast('Please enter an Application ID.', 'error');
      return;
    }
    await fetchTrackApplication(appId);
  }

  async function fetchTrackApplication(appId) {
    const btn = document.getElementById('trackSubmitBtn');
    const resultContainer = document.getElementById('trackResultContainer');
    if (!resultContainer) return;

    setButtonLoading(btn, true, 'Tracking...');
    resultContainer.classList.remove('hidden');
    resultContainer.innerHTML = '<div class="loading-state">Fetching application status...</div>';

    try {
      const data = await apiRequest(
        `${API_CONFIG.ENDPOINTS.TRACK_PASS}/${encodeURIComponent(appId)}`,
        { skipAuthRedirect: true }
      );

      const steps = ['pending', 'verified', 'approved', 'active'];
      const currentIdx = steps.indexOf(data.applicationStatus);
      const isTerminalAlert =
        data.applicationStatus === 'rejected' || data.applicationStatus === 'expired';

      const timelineHtml = isTerminalAlert
        ? `<div class="demo-banner" style="margin: 16px 0;"><strong>Status: ${escapeHtml(formatStatusLabel(data.applicationStatus))}</strong><p>This application is currently marked as ${escapeHtml(data.applicationStatus)}.</p></div>`
        : `<div class="status-timeline">
            ${steps
              .map((step, idx) => {
                const cls =
                  idx < currentIdx ? 'reached' : idx === currentIdx ? 'current' : '';
                return `<div class="timeline-step ${cls}">${escapeHtml(formatStatusLabel(step))}</div>`;
              })
              .join('')}
          </div>`;

      const payLabel =
        data.paymentMode === 'demo' && data.paymentStatus === 'pending'
          ? 'Pending (Demo Mode)'
          : formatStatusLabel(data.paymentStatus);

      resultContainer.innerHTML = `
        <div class="track-result-card dark-surface">
          <div class="pass-card-top">
            <div class="pass-card-title">
              <span class="pass-card-icon">${data.transportType === 'bus' ? '🚌' : '🚆'}</span>
              <div>
                <div class="pass-card-id">${escapeHtml(data.applicationId)}</div>
                <div class="pass-card-sub">${escapeHtml(capitalize(data.transportType))} • ${escapeHtml(data.passPlanLabel)}</div>
              </div>
            </div>
            <div class="pass-card-badges">
              <span class="status-pill status-${escapeHtml(data.applicationStatus)}">Application: ${escapeHtml(formatStatusLabel(data.applicationStatus))}</span>
              <span class="status-pill status-${escapeHtml(data.paymentStatus)}">Payment: ${escapeHtml(payLabel)}</span>
            </div>
          </div>

          ${timelineHtml}

          <div class="pass-card-details">
            <div class="pass-detail-item">
              <span class="pass-detail-label">Passenger Name</span>
              <span class="pass-detail-value">${escapeHtml(data.passengerName)}</span>
            </div>
            <div class="pass-detail-item">
              <span class="pass-detail-label">Route</span>
              <span class="pass-detail-value">${escapeHtml(data.boardingPoint)} → ${escapeHtml(data.destination)}</span>
            </div>
            <div class="pass-detail-item">
              <span class="pass-detail-label">Amount</span>
              <span class="pass-detail-value">₹${escapeHtml(data.amount)}</span>
            </div>
            <div class="pass-detail-item">
              <span class="pass-detail-label">Application Date</span>
              <span class="pass-detail-value">${escapeHtml(formatDate(data.appliedDate, true))}</span>
            </div>
            <div class="pass-detail-item">
              <span class="pass-detail-label">Valid From</span>
              <span class="pass-detail-value">${escapeHtml(formatDate(data.validFrom))}</span>
            </div>
            <div class="pass-detail-item">
              <span class="pass-detail-label">Valid Until</span>
              <span class="pass-detail-value">${escapeHtml(formatDate(data.validUntil))}</span>
            </div>
          </div>

          <div class="ticket-qr" style="border-top: 1px solid rgba(194,24,91,0.25); padding-bottom: 0;">
            <div class="mini-qr" id="trackQrBox" style="background: #fff; padding: 8px;"></div>
            <p class="qr-ref-note" style="color: var(--accent);">Application reference QR</p>
          </div>
        </div>
      `;

      renderSafeQrSvg(document.getElementById('trackQrBox'), data.qrSvg);
    } catch (error) {
      resultContainer.innerHTML = `<div class="empty-state"><p>${escapeHtml(error.message)}</p></div>`;
      showToast(error.message, 'error');
    } finally {
      setButtonLoading(btn, false);
    }
  }

  // ---------- Init & Global Bindings ----------
  document.addEventListener('DOMContentLoaded', () => {
    selectTransport('bus');
    setupOTPInputs();
    restoreSession();
  });

  window.addEventListener('hashchange', () => {
    const pageId = HASH_PAGE_MAP[window.location.hash];
    if (pageId) navigateTo(pageId);
  });

  // Expose handlers referenced by inline HTML attributes
  window.handleLogin = handleLogin;
  window.handleSignup = handleSignup;
  window.showLogin = showLogin;
  window.showSignup = showSignup;
  window.logout = logout;
  window.navigateTo = navigateTo;
  window.handleBrandClick = handleBrandClick;
  window.goBack = goBack;
  window.selectTransport = selectTransport;
  window.formatAadhar = formatAadhar;
  window.proceedToPayment = proceedToPayment;
  window.selectPayment = selectPayment;
  window.verifyOTP = verifyOTP;
  window.resendOTP = resendOTP;
  window.confirmPayment = confirmPayment;
  window.downloadTicket = downloadTicket;
  window.bookAnother = bookAnother;
  window.loadMyPasses = loadMyPasses;
  window.viewPassDetails = viewPassDetails;
  window.quickTrack = quickTrack;
  window.handleTrackApplication = handleTrackApplication;
})();
