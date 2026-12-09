let currentUser = null;
let selectedTransport = 'bus';
let selectedPass = null;
let selectedPayment = null;
let bookingData = {};

const destinations = {
  bus: ['Koyambedu', 'Anna Nagar', 'Avadi'],
  train: ['Tiruvallur', 'Arakkonam Junction', 'Tiruttani']
};

function showPage(pageId) {
  document.querySelectorAll('.page').forEach(page => page.classList.remove('active'));
  document.getElementById(pageId).classList.add('active');
  window.scrollTo(0, 0);
}

function goBack(pageId) {
  document.getElementById('otpSection').classList.add('hidden');
  document.getElementById('qrSection').classList.add('hidden');
  document.querySelectorAll('.payment-option').forEach(opt => opt.classList.remove('selected'));
  document.querySelectorAll('.otp-input').forEach(input => input.value = '');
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

function handleLogin(event) {
  event.preventDefault();
  const email = document.getElementById('loginEmail').value;
  currentUser = { name: email.split('@')[0], email };
  localStorage.setItem('user', JSON.stringify(currentUser));
  document.getElementById('userName').textContent = `Welcome, ${currentUser.name}`;
  showPage('bookingPage');
}

function handleSignup(event) {
  event.preventDefault();
  const name = document.getElementById('signupName').value;
  const email = document.getElementById('signupEmail').value;
  const phone = document.getElementById('signupPhone').value;
  currentUser = { name, email, phone };
  localStorage.setItem('user', JSON.stringify(currentUser));
  document.getElementById('userName').textContent = `Welcome, ${currentUser.name}`;
  showPage('bookingPage');
}

function logout() {
  currentUser = null;
  localStorage.removeItem('user');
  showPage('loginPage');
  document.getElementById('loginEmail').value = '';
  document.getElementById('loginPassword').value = '';
}

function selectTransport(type) {
  selectedTransport = type;
  selectedPass = null;
  document.getElementById('busBtn').classList.toggle('active', type === 'bus');
  document.getElementById('trainBtn').classList.toggle('active', type === 'train');
  document.querySelectorAll('.bus-option').forEach(el => { el.classList.toggle('hidden', type !== 'bus'); el.classList.remove('selected'); });
  document.querySelectorAll('.train-option').forEach(el => { el.classList.toggle('hidden', type !== 'train'); el.classList.remove('selected'); });
  const destSelect = document.getElementById('destination');
  destSelect.innerHTML = '<option value="" disabled selected>Select Destination</option>';
  destinations[type].forEach(dest => destSelect.innerHTML += `<option value="${dest}">${dest}</option>`);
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

document.addEventListener('click', function(e) {
  const passOption = e.target.closest('.pass-option');
  if (passOption && !passOption.classList.contains('hidden')) {
    document.querySelectorAll('.pass-option:not(.hidden)').forEach(opt => opt.classList.remove('selected'));
    passOption.classList.add('selected');
    selectedPass = { type: passOption.dataset.type, price: parseInt(passOption.dataset.price) };
  }
});

function proceedToPayment(event) {
  event.preventDefault();
  if (!selectedPass) { alert('Please select a pass type'); return; }
  const name = document.getElementById('passengerName').value;
  const age = document.getElementById('passengerAge').value;
  const gender = document.getElementById('passengerGender').value;
  const aadhar = document.getElementById('passengerAadhar').value;
  const mobile = document.getElementById('passengerMobile').value;
  const boarding = document.getElementById('boardingPoint').value;
  const destination = document.getElementById('destination').value;
  if (!gender || !boarding || !destination || !aadhar || !mobile) { alert('Please fill all fields'); return; }
  if (mobile.length !== 10) { alert('Please enter valid 10-digit mobile number'); return; }
  
  bookingData = { name, age, gender, aadhar, mobile, transport: selectedTransport, passType: selectedPass.type, price: selectedPass.price, boarding, destination };
  const passTypeName = selectedPass.type === 'monthly' ? 'Monthly Pass' : selectedPass.type === 'unlimited' ? 'Unlimited Travel' : '3 Months Pass';
  document.getElementById('summaryPassType').textContent = `${selectedTransport.toUpperCase()} - ${passTypeName}`;
  document.getElementById('summaryRoute').textContent = `${boarding} → ${destination}`;
  document.getElementById('summaryPassenger').textContent = `${name} (${age}/${gender.charAt(0).toUpperCase()})`;
  document.getElementById('summaryMobile').textContent = mobile;
  document.getElementById('summaryAadhar').textContent = aadhar;
  document.getElementById('summaryAmount').textContent = `₹${selectedPass.price}`;
  showPage('paymentPage');
}

function selectPayment(method) {
  selectedPayment = method;
  document.querySelectorAll('.payment-option').forEach(opt => opt.classList.remove('selected'));
  event.currentTarget.classList.add('selected');
  document.getElementById('qrSection').classList.add('hidden');
  document.getElementById('otpSection').classList.remove('hidden');
  document.querySelector('.otp-input[data-index="0"]').focus();
}

function setupOTPInputs() {
  const otpInputs = document.querySelectorAll('.otp-input');
  otpInputs.forEach((input, index) => {
    input.addEventListener('input', function(e) {
      this.value = this.value.replace(/[^0-9]/g, '');
      if (this.value.length === 1 && index < otpInputs.length - 1) otpInputs[index + 1].focus();
    });
    input.addEventListener('keydown', function(e) {
      if (e.key === 'Backspace' && this.value === '' && index > 0) otpInputs[index - 1].focus();
    });
    input.addEventListener('paste', function(e) {
      e.preventDefault();
      const pastedData = e.clipboardData.getData('text').replace(/[^0-9]/g, '').slice(0, 6);
      pastedData.split('').forEach((char, i) => { if (otpInputs[i]) otpInputs[i].value = char; });
    });
  });
}

function verifyOTP() {
  let otp = '';
  document.querySelectorAll('.otp-input').forEach(input => otp += input.value);
  if (otp.length !== 6) { alert('Please enter complete 6-digit OTP'); return; }
  document.getElementById('otpSection').classList.add('hidden');
  document.getElementById('qrSection').classList.remove('hidden');
  const passTypeName = bookingData.passType === 'monthly' ? 'Monthly Pass' : bookingData.passType === 'unlimited' ? 'Unlimited Travel' : '3 Months Pass';
  document.getElementById('qrPassType').textContent = `${bookingData.transport.toUpperCase()} - ${passTypeName}`;
  document.getElementById('qrAmount').textContent = `₹${bookingData.price}`;
  generateQR();
}

function resendOTP() {
  alert('OTP has been resent to your mobile number');
  document.querySelectorAll('.otp-input').forEach(input => input.value = '');
  document.querySelector('.otp-input[data-index="0"]').focus();
}

function generateQR() {
  const qrContainer = document.getElementById('qrCode');
  const size = 170;
  let svg = `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="white"/>`;
  for (let y = 20; y < size - 20; y += 10) {
    for (let x = 20; x < size - 20; x += 10) {
      if (Math.random() > 0.5) svg += `<rect x="${x}" y="${y}" width="9" height="9" fill="#1a0a14"/>`;
    }
  }
  [[15, 15], [size - 45, 15], [15, size - 45]].forEach(([x, y]) => {
    svg += `<rect x="${x}" y="${y}" width="30" height="30" fill="#c2185b"/><rect x="${x+5}" y="${y+5}" width="20" height="20" fill="white"/><rect x="${x+10}" y="${y+10}" width="10" height="10" fill="#c2185b"/>`;
  });
  svg += '</svg>';
  qrContainer.innerHTML = svg;
}

function confirmPayment() { generateTicket(); showPage('ticketPage'); }

function generateTicket() {
  const ticketId = 'CTP-' + Math.random().toString(36).substr(2, 9).toUpperCase();
  const today = new Date();
  const validFrom = today.toLocaleDateString('en-IN');
  let validUntil;
  if (bookingData.passType === 'monthly') { const d = new Date(today); d.setMonth(d.getMonth() + 1); validUntil = d.toLocaleDateString('en-IN'); }
  else if (bookingData.passType === '3months') { const d = new Date(today); d.setMonth(d.getMonth() + 3); validUntil = d.toLocaleDateString('en-IN'); }
  else { const d = new Date(today); d.setFullYear(d.getFullYear() + 1); validUntil = d.toLocaleDateString('en-IN'); }
  const passTypeName = bookingData.passType === 'monthly' ? 'Monthly Pass' : bookingData.passType === 'unlimited' ? 'Unlimited Travel' : '3 Months Pass';
  
  document.getElementById('ticketIcon').textContent = bookingData.transport === 'bus' ? '🚌' : '🚆';
  document.getElementById('ticketId').textContent = ticketId;
  document.getElementById('ticketName').textContent = bookingData.name;
  document.getElementById('ticketAgeGender').textContent = `${bookingData.age} / ${bookingData.gender.charAt(0).toUpperCase()}`;
  document.getElementById('ticketAadhar').textContent = bookingData.aadhar;
  document.getElementById('ticketMobile').textContent = bookingData.mobile;
  document.getElementById('ticketPassType').textContent = passTypeName;
  document.getElementById('ticketTransport').textContent = bookingData.transport === 'bus' ? 'Bus' : 'Train';
  document.getElementById('ticketFrom').textContent = bookingData.boarding;
  document.getElementById('ticketTo').textContent = bookingData.destination;
  document.getElementById('ticketValidFrom').textContent = validFrom;
  document.getElementById('ticketValidUntil').textContent = validUntil;
  document.getElementById('ticketAmount').textContent = `₹${bookingData.price}`;
  document.getElementById('ticketDate').textContent = today.toLocaleString('en-IN');
  generateMiniQR();
  bookingData.ticketId = ticketId; bookingData.validFrom = validFrom; bookingData.validUntil = validUntil; bookingData.generatedOn = today.toLocaleString('en-IN'); bookingData.passTypeName = passTypeName;
}

function generateMiniQR() {
  const qrContainer = document.getElementById('ticketQR');
  const size = 100;
  let svg = `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="white"/>`;
  for (let y = 15; y < size - 15; y += 6) { for (let x = 15; x < size - 15; x += 6) { if (Math.random() > 0.5) svg += `<rect x="${x}" y="${y}" width="5" height="5" fill="#1a0a14"/>`; } }
  [[8, 8], [size - 28, 8], [8, size - 28]].forEach(([x, y]) => { svg += `<rect x="${x}" y="${y}" width="20" height="20" fill="#c2185b"/><rect x="${x+3}" y="${y+3}" width="14" height="14" fill="white"/><rect x="${x+6}" y="${y+6}" width="8" height="8" fill="#c2185b"/>`; });
  svg += '</svg>';
  qrContainer.innerHTML = svg;
}

function downloadTicket() {
  const content = `
╔══════════════════════════════════════════════════════════════╗
║                    CHENNAI TRANSIT PASS                       ║
╠══════════════════════════════════════════════════════════════╣
║  Ticket ID: ${bookingData.ticketId}                                      ║
╠══════════════════════════════════════════════════════════════╣
║  PASSENGER DETAILS                                            ║
║  Name: ${bookingData.name.padEnd(52)}║
║  Age/Gender: ${(bookingData.age + ' / ' + bookingData.gender).padEnd(46)}║
║  Aadhar: ${bookingData.aadhar.padEnd(50)}║
║  Mobile: ${bookingData.mobile.padEnd(50)}║
╠══════════════════════════════════════════════════════════════╣
║  PASS DETAILS                                                 ║
║  Type: ${bookingData.passTypeName.padEnd(52)}║
║  Transport: ${(bookingData.transport === 'bus' ? 'Bus' : 'Train').padEnd(47)}║
╠══════════════════════════════════════════════════════════════╣
║  ROUTE                                                        ║
║  From: ${bookingData.boarding.padEnd(52)}║
║  To: ${bookingData.destination.padEnd(54)}║
╠══════════════════════════════════════════════════════════════╣
║  Valid From: ${bookingData.validFrom.padEnd(46)}║
║  Valid Until: ${bookingData.validUntil.padEnd(45)}║
╠══════════════════════════════════════════════════════════════╣
║  AMOUNT PAID: ₹${String(bookingData.price).padEnd(43)}║
╠══════════════════════════════════════════════════════════════╣
║  Generated: ${bookingData.generatedOn.padEnd(47)}║
║            Show this pass to the conductor/checker            ║
╚══════════════════════════════════════════════════════════════╝`;
  const blob = new Blob([content], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `Chennai_Transit_Pass_${bookingData.ticketId}.txt`;
  a.click();
  alert('Ticket downloaded successfully!');
}

function bookAnother() {
  document.getElementById('bookingForm').reset();
  selectedPass = null; selectedPayment = null;
  document.querySelectorAll('.pass-option').forEach(opt => opt.classList.remove('selected'));
  document.querySelectorAll('.payment-option').forEach(opt => opt.classList.remove('selected'));
  document.getElementById('otpSection').classList.add('hidden');
  document.getElementById('qrSection').classList.add('hidden');
  document.querySelectorAll('.otp-input').forEach(input => input.value = '');
  selectTransport('bus');
  showPage('bookingPage');
}

document.addEventListener('DOMContentLoaded', function() {
  const savedUser = localStorage.getItem('user');
  if (savedUser) { currentUser = JSON.parse(savedUser); document.getElementById('userName').textContent = `Welcome, ${currentUser.name}`; showPage('bookingPage'); }
  selectTransport('bus');
  setupOTPInputs();
});
