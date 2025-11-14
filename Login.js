// login.js (modular v10) — updated to sign-out after signup and avoid auto-redirects
import { auth, db } from "./firebase.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  GoogleAuthProvider,
  signInWithPopup,
  setPersistence,
  browserLocalPersistence
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { ref, set, get } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

/* Elements */
const signInForm = document.getElementById('signin');
const signUpForm = document.getElementById('signup');
const showSignup = document.getElementById('show-signup');
const showSignin = document.getElementById('show-signin');
const signupBtn = document.getElementById('signup-btn');
const signinBtn = document.getElementById('signin-btn');
const signupMsg = document.getElementById('signup-message');
const signinMsg = document.getElementById('signin-message');
const googleBtnMod = document.getElementById('google-btn-mod');

/* Toggle */
showSignup?.addEventListener('click', () => {
  signInForm.classList.add('hidden');
  signUpForm.classList.remove('hidden');
});
showSignin?.addEventListener('click', () => {
  signUpForm.classList.add('hidden');
  signInForm.classList.remove('hidden');
});

/* helper show */
function show(el, text, ok = false) {
  if (!el) return;
  el.textContent = text;
  el.style.color = ok ? 'green' : 'red';
}

/* Sign Up */
signupBtn?.addEventListener('click', async (e) => {
  e.preventDefault();
  const name = document.getElementById('signup-name').value.trim();
  const email = document.getElementById('signup-email').value.trim();
  const password = document.getElementById('signup-password').value.trim();

  if (!name || !email || !password) {
    show(signupMsg, "⚠️ Please fill all fields.", false);
    return;
  }

  try {
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;
    const userId = "#MLK" + Math.floor(1000 + Math.random() * 9000);

    // Save profile in DB
    await set(ref(db, "users/" + user.uid), {
      name, email, userId, createdAt: Date.now()
    });

    // Immediately sign the user out so they must sign in manually
    await signOut(auth);

    show(signupMsg, "✅ Account created. Please sign in.", true);

    setTimeout(() => {
      // switch UI to sign-in
      signUpForm.classList.add('hidden');
      signInForm.classList.remove('hidden');
      signupMsg.textContent = "";
      document.getElementById('signup-name').value = "";
      document.getElementById('signup-email').value = "";
      document.getElementById('signup-password').value = "";
    }, 900);

  } catch (err) {
    console.error(err);
    show(signupMsg, err.message || 'Signup error', false);
  }
});

/* Sign In */
signinBtn?.addEventListener('click', async (e) => {
  e.preventDefault();
  const email = document.getElementById('signin-email').value.trim();
  const password = document.getElementById('signin-password').value.trim();

  if (!email || !password) {
    show(signinMsg, "⚠️ Enter email & password.", false);
    return;
  }

  try {
    // set one-time redirect flag so onAuthStateChanged knows to redirect
    sessionStorage.setItem('doRedirect', '1');

    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;

    const snapshot = await get(ref(db, "users/" + user.uid));
    if (!snapshot.exists()) {
      show(signinMsg, "⚠️ No profile found in DB.", false);
      return;
    }
    const userData = snapshot.val();
    // persist for dashboard
    localStorage.setItem("medilinkUser", JSON.stringify(userData));

    show(signinMsg, `✅ Welcome back, ${userData.name || 'User'}! Redirecting...`, true);

    // onAuthStateChanged will handle the actual redirect because doRedirect is set
  } catch (err) {
    console.error(err);
    show(signinMsg, err.message, false);
  }
});

/* Google (modular) */
googleBtnMod?.addEventListener('click', async (e) => {
  e.preventDefault();
  const provider = new GoogleAuthProvider();
  try {
    sessionStorage.setItem('doRedirect', '1');
    const result = await signInWithPopup(auth, provider);
    const user = result.user;

    // Ensure profile exists
    const snapshot = await get(ref(db, `users/${user.uid}`));
    if (!snapshot.exists()) {
      const userId = "#MLK" + Math.floor(1000 + Math.random() * 9000);
      await set(ref(db, `users/${user.uid}`), {
        name: user.displayName || 'User',
        email: user.email || '',
        userId,
        createdAt: Date.now()
      });
      localStorage.setItem('medilinkUser', JSON.stringify({ name: user.displayName || 'User', email: user.email || '' }));
    } else {
      localStorage.setItem('medilinkUser', JSON.stringify(snapshot.val()));
    }
  } catch (err) {
    console.error(err);
    show(signinMsg, err.message || 'Google sign-in failed', false);
  }
});

/* Keep session persistent & auto-redirect if a new sign-in just happened */
setPersistence(auth, browserLocalPersistence).catch(e => console.warn('persistence err', e));

onAuthStateChanged(auth, async (user) => {
  const doRedirect = sessionStorage.getItem('doRedirect') === '1';

  if (user && doRedirect) {
    // consume flag and redirect to dashboard
    sessionStorage.removeItem('doRedirect');

    // refresh localStorage with latest DB user data
    try {
      const snapshot = await get(ref(db, "users/" + user.uid));
      if (snapshot.exists()) {
        localStorage.setItem("medilinkUser", JSON.stringify(snapshot.val()));
      }
    } catch (e) {
      console.warn("Could not refresh user data:", e);
    }

    // redirect
    window.location.replace("dashboard.html");
  } else {
    if (user) {
      // user restored session — do not redirect (prevents auto-redirect right after signup)
      console.log('session restored, not redirecting automatically');
    }
  }
});
