import { auth, db } from './firebase-config.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { doc, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const $ = (s) => document.querySelector(s);

onAuthStateChanged(auth, (user) => {
  if (!user) {
    window.location.replace('index.html');
  }
});

// --- Student Registration ---
$('#btn-student').addEventListener('click', async () => {
  const user = auth.currentUser;
  if (!user) return;

  const section = $('#reg-section').value.trim();
  const year = $('#reg-year').value.trim();

  if (!section || !year) {
    $('#role-message').textContent = "Please enter your Section and Year before continuing.";
    return;
  }

  const btn = $('#btn-student');
  btn.disabled = true;
  btn.textContent = "Saving...";

  try {
    await setDoc(doc(db, 'users', user.uid), {
      email: user.email,
      displayName: user.displayName,
      role: 'student',
      faceEnrolled: false,
      section: section,
      year: year,
      createdAt: serverTimestamp()
    });
    window.location.replace('register-face.html');
  } catch (error) {
    console.error(error);
    $('#role-message').textContent = error.message;
    btn.disabled = false;
    btn.textContent = "Continue as Student";
  }
});

// --- Admin Registration ---
$('#btn-admin').addEventListener('click', async () => {
  const user = auth.currentUser;
  if (!user) return;

  const btn = $('#btn-admin');
  btn.disabled = true;
  btn.innerHTML = 'Saving...';

  try {
    await setDoc(doc(db, 'users', user.uid), {
      email: user.email,
      displayName: user.displayName,
      role: 'admin',
      faceEnrolled: false,
      createdAt: serverTimestamp()
    });
    window.location.replace('dashboard-admin.html');
  } catch (error) {
    console.error(error);
    $('#role-message').textContent = error.message;
    btn.disabled = false;
    // Restore original button contents
    btn.innerHTML = `
      <div style="background: #f3f4f6; color: #374151; padding: 10px; border-radius: 8px; display: flex; align-items: center; justify-content: center;">
        <i class="bi bi-person-badge-fill fs-5"></i>
      </div>
      <div>
        <div style="font-weight: 600; color: #111827;">Administrator</div>
        <div style="font-size: 12px; color: #667085;">I need to create and manage events.</div>
      </div>
    `;
  }
});