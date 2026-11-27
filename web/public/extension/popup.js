// Using Firebase REST API for Chrome Extension to avoid bundling
const FIREBASE_API_KEY = "AIzaSyCfyjljvW2agx5W-Ka4LLkHRPbUaFDdXLE";

document.addEventListener('DOMContentLoaded', () => {
  const loginView = document.getElementById('loginView');
  const signupView = document.getElementById('signupView');
  const dashboardView = document.getElementById('dashboardView');
  
  const loginBtn = document.getElementById('loginBtn');
  const signupBtn = document.getElementById('signupBtn');
  const logoutBtn = document.getElementById('logoutBtn');
  
  const loginEmailInput = document.getElementById('loginEmail');
  const loginPasswordInput = document.getElementById('loginPassword');
  const signupUsernameInput = document.getElementById('signupUsername');
  const signupEmailInput = document.getElementById('signupEmail');
  const signupPasswordInput = document.getElementById('signupPassword');
  
  const loginErrorMsg = document.getElementById('loginErrorMsg');
  const signupErrorMsg = document.getElementById('signupErrorMsg');
  const userEmailDisplay = document.getElementById('userEmailDisplay');
  const pointsValue = document.getElementById('pointsValue');
  const dashboardBtn = document.getElementById('dashboardBtn');
  
  const toSignup = document.getElementById('toSignup');
  const toLogin = document.getElementById('toLogin');

  const connectionToggle = document.getElementById('connectionToggle');
  const statusDot = document.getElementById('statusDot');
  const statusText = document.getElementById('statusText');

  // Check login state
  chrome.storage.local.get(['userToken', 'userEmail', 'isConnected'], (result) => {
    if (result.userToken) {
      showDashboard(result.userEmail);
      if (result.isConnected !== undefined) {
        connectionToggle.checked = result.isConnected;
        updateStatusUI(result.isConnected);
      }
    } else {
      showLogin();
    }
  });

  function updateStatusUI(connected) {
    if (connected) {
      statusDot.classList.remove('inactive');
      statusText.classList.remove('inactive');
      statusText.innerText = 'Connected to Network';
    } else {
      statusDot.classList.add('inactive');
      statusText.classList.add('inactive');
      statusText.innerText = 'Network Paused';
    }
  }

  connectionToggle.addEventListener('change', () => {
    const connected = connectionToggle.checked;
    updateStatusUI(connected);
    chrome.storage.local.set({ isConnected: connected });
    chrome.runtime.sendMessage({ type: connected ? "START_MINING" : "STOP_MINING" });
  });

  function showLogin() {
    loginView.style.display = 'flex';
    signupView.style.display = 'none';
    dashboardView.style.display = 'none';
  }

  function showSignup() {
    loginView.style.display = 'none';
    signupView.style.display = 'flex';
    dashboardView.style.display = 'none';
  }

  function showDashboard(email) {
    loginView.style.display = 'none';
    signupView.style.display = 'none';
    dashboardView.style.display = 'flex';
    userEmailDisplay.innerText = `Logged in as: ${email}`;
  }

  toSignup.addEventListener('click', (e) => {
    e.preventDefault();
    showSignup();
  });

  toLogin.addEventListener('click', (e) => {
    e.preventDefault();
    showLogin();
  });

  async function handleAuth(type, email, password) {
    const endpoint = type === 'login' 
      ? `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_API_KEY}`
      : `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${FIREBASE_API_KEY}`;
    
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true })
    });
    
    const data = await res.json();
    if (data.error) throw new Error(data.error.message);
    return data;
  }

  loginBtn.addEventListener('click', async () => {
    const email = loginEmailInput.value.trim();
    const password = loginPasswordInput.value;
    loginErrorMsg.style.display = 'none';

    if (!email || !password) {
      loginErrorMsg.innerText = 'Please enter your email and password.';
      loginErrorMsg.style.display = 'block';
      return;
    }

    loginBtn.disabled = true;
    loginBtn.innerText = 'Authenticating...';

    try {
      const data = await handleAuth('login', email, password);
      chrome.storage.local.set({ userToken: data.idToken, userEmail: email, isConnected: true }, () => {
        showDashboard(email);
        connectionToggle.checked = true;
        updateStatusUI(true);
        chrome.runtime.sendMessage({ type: "START_MINING" });
      });
    } catch (error) {
      loginErrorMsg.innerText = error.message === "INVALID_LOGIN_CREDENTIALS" ? "Invalid email or password." : "Authentication failed.";
      loginErrorMsg.style.display = 'block';
    } finally {
      loginBtn.disabled = false;
      loginBtn.innerText = 'Authenticate to Network';
    }
  });

  signupBtn.addEventListener('click', async () => {
    const email = signupEmailInput.value.trim();
    const password = signupPasswordInput.value;
    const username = signupUsernameInput.value;
    signupErrorMsg.style.display = 'none';

    if (!email || !password || !username) {
      signupErrorMsg.innerText = 'Please fill in all fields.';
      signupErrorMsg.style.display = 'block';
      return;
    }

    signupBtn.disabled = true;
    signupBtn.innerText = 'Creating Account...';

    try {
      const data = await handleAuth('signup', email, password);
      chrome.storage.local.set({ userToken: data.idToken, userEmail: email, isConnected: true }, () => {
        showDashboard(email);
        connectionToggle.checked = true;
        updateStatusUI(true);
        chrome.runtime.sendMessage({ type: "START_MINING" });
      });
    } catch (error) {
      signupErrorMsg.innerText = error.message === "EMAIL_EXISTS" ? "Email already registered." : "Account creation failed.";
      signupErrorMsg.style.display = 'block';
    } finally {
      signupBtn.disabled = false;
      signupBtn.innerText = 'Join Network';
    }
  });

  logoutBtn.addEventListener('click', () => {
    chrome.storage.local.remove(['userToken', 'userEmail'], () => {
      showLogin();
      chrome.runtime.sendMessage({ type: "STOP_MINING" });
    });
  });

  setInterval(() => {
    chrome.storage.local.get(['userToken'], (result) => {
      if (result.userToken) {
        let currentPoints = parseInt(pointsValue.innerText.replace(/,/g, ''), 10);
        if (Math.random() > 0.5) {
          currentPoints += Math.floor(Math.random() * 3) + 1;
          pointsValue.innerText = currentPoints.toLocaleString();
        }
      }
    });
  }, 3000);

  dashboardBtn.addEventListener('click', () => {
    const dashboardUrl = "http://localhost:3000/dashboard";
    if (typeof chrome !== 'undefined' && chrome.tabs) {
      chrome.tabs.create({ url: dashboardUrl });
    } else {
      window.open(dashboardUrl, '_blank');
    }
  });
});
