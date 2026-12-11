import { auth, db, googleProvider } from './firebase-config.js';
import { signInWithPopup, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const $ = (s) => document.querySelector(s);

const signInBtn = $('#google-sign-in');
const btnLabel = $('#sign-in-label');
const spinner = $('#sign-in-spinner');
const authMsg = $('#auth-message');

// If the user is already logged in when they hit the page, route them correctly.
onAuthStateChanged(auth, async (user) => {
  if (user) {
    await routeUser(user);
  }
});

signInBtn.addEventListener('click', async () => {
  try {
    // 1. CALL THE POPUP FIRST! Do not touch the DOM before this line.
    const result = await signInWithPopup(auth, googleProvider);

    // 2. NOW we can safely update the UI (since the popup already opened)
    btnLabel.textContent = 'Signing in...';
    spinner.classList.remove('d-none');
    signInBtn.disabled = true;
    authMsg.textContent = '';

    // 3. Route the user
    await routeUser(result.user);

  } catch (error) {
    console.error(error);
    authMsg.textContent = error.message;
    // Reset button on error
    btnLabel.textContent = 'Continue with Google';
    spinner.classList.add('d-none');
    signInBtn.disabled = false;
  }
});

async function routeUser(user) {
  try {
    // Check Firestore for the user's profile
    const userRef = doc(db, 'users', user.uid);
    const userSnap = await getDoc(userRef);

    if (!userSnap.exists()) {
      // BRAND NEW USER: No document in Firestore
      window.location.replace('select-role.html');
      return;
    }

    // EXISTING USER: Route based on role
    const profile = userSnap.data();
    
    if (profile.role === 'admin') {
      window.location.replace('dashboard-admin.html');
    } else {
      // If student, check if they have enrolled their face yet
      if (profile.faceEnrolled) {
        window.location.replace('dashboard-student.html');
      } else {
        window.location.replace('register-face.html');
      }
    }

  } catch (error) {
    console.error("Routing error:", error);
    authMsg.textContent = "Could not fetch user profile. Please try again.";
    btnLabel.textContent = 'Continue with Google';
    spinner.classList.add('d-none');
    signInBtn.disabled = false;
  }
}