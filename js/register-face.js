import { auth, db } from './firebase-config.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { doc, getDoc, updateDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
// Using the exact CDN version of face-api.js that matches the models we downloaded
import * as faceapi from 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api/dist/face-api.esm.js';

const video = document.querySelector('#camera');
const challengeEl = document.querySelector('#challenge');
const statusEl = document.querySelector('#enrollment-status');

let stream; 
let complete = false;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function stopCamera() { 
  stream?.getTracks().forEach((track) => track.stop()); 
}

function eyeAspectRatio(landmarks) {
  const left = landmarks.getLeftEye(); 
  const right = landmarks.getRightEye();
  const ear = (eye) => (
    Math.hypot(eye[1].x-eye[5].x, eye[1].y-eye[5].y) + 
    Math.hypot(eye[2].x-eye[4].x, eye[2].y-eye[4].y)
  ) / (2 * Math.hypot(eye[0].x-eye[3].x, eye[0].y-eye[3].y));
  return (ear(left) + ear(right)) / 2;
}

function headPosition(landmarks) { 
  const jaw = landmarks.getJawOutline(); 
  const nose = landmarks.getNose(); 
  // Add a minus sign to invert the X-axis calculation because the camera is mirrored
  return -(nose[3].x - (jaw[0].x + jaw[16].x) / 2) / Math.max(1, jaw[16].x - jaw[0].x); 
}

async function detect() { 
  return faceapi.detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.55 }))
    .withFaceLandmarks()
    .withFaceDescriptor(); 
}

async function waitForFace() { 
  for (;;) { 
    const result = await detect(); 
    if (result) return result; 
    statusEl.textContent = 'No face detected — center your face in the camera.'; 
    await sleep(250); 
  } 
}

async function enroll(user) {
  try {
    // 1. Load Models
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri('/models'),
      faceapi.nets.faceLandmark68Net.loadFromUri('/models'),
      faceapi.nets.faceRecognitionNet.loadFromUri('/models')
    ]);
  } catch (err) {
    console.error("Model load error:", err);
    statusEl.textContent = "Failed to load AI models. Make sure the /models folder is correct.";
    return;
  }

  try {
    // 2. Start Camera
    stream = await navigator.mediaDevices.getUserMedia({ 
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, 
      audio: false 
    });
    video.srcObject = stream; 
    await video.play();
  } catch (err) {
    console.error("Camera error:", err);
    statusEl.textContent = "Camera permission required. Please allow camera access and refresh.";
    return;
  }

  // 3. Always use the head turn challenge
  challengeEl.textContent = 'Liveness check: Turn your head to your left.';
  
  statusEl.textContent = 'Hold still for a moment so we can establish a baseline.';
  const baseline = await waitForFace();
  const base = headPosition(baseline.landmarks);

  // 4. Detect action
  for (let i = 0; i < 60; i += 1) {
    const current = await detect();
    if (current) {
      // Check for head turn
      const passed = headPosition(current.landmarks) < base - 0.09;
        
      if (passed) {
        challengeEl.className = 'alert alert-success mt-3 mb-2'; 
        challengeEl.textContent = 'Liveness verified. Saving your enrollment…';
        
        await updateDoc(doc(db, 'users', user.uid), { 
          faceDescriptor: Array.from(current.descriptor), 
          faceEnrolled: true, 
          faceEnrolledAt: serverTimestamp(), 
          updatedAt: serverTimestamp() 
        });
        
        complete = true; 
        stopCamera(); 
        window.location.replace('dashboard-student.html'); 
        return;
      }
    }
    await sleep(120);
  }
  statusEl.textContent = 'We could not verify that action. Refresh the page to try again.';
}

onAuthStateChanged(auth, async (user) => {
  if (!user) { window.location.replace('index.html'); return; }
  const profile = await getDoc(doc(db, 'users', user.uid));
  if (profile.data()?.role === 'admin') { window.location.replace('dashboard-admin.html'); return; }
  
  await enroll(user);
});

window.addEventListener('pagehide', () => { if (!complete) stopCamera(); });

// Auth buttons - Show Modal instead of direct logout
$('#sign-out').onclick = () => new bootstrap.Modal('#logoutModal').show();
if($('#sign-out-mobile')) {
  $('#sign-out-mobile').onclick = () => new bootstrap.Modal('#logoutModal').show();
}

// Handle actual logout from the modal
$('#btn-confirm-logout').onclick = () => {
  signOut(auth);
};