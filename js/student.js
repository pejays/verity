import { auth, db } from "./firebase-config.js";
import {
  onAuthStateChanged,
  signOut,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection,
  getDocs,
  doc,
  getDoc,
  addDoc,
  serverTimestamp,
  query,
  where
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import * as faceapi from 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api/dist/face-api.esm.js';

// ==========================================
// 1. DOM Elements & Global State
// ==========================================
const video = document.querySelector("#verify-camera");
const challengeEl = document.querySelector("#verify-challenge");
const statusEl = document.querySelector("#verify-status");
const modal = new bootstrap.Modal("#verify-modal");
const scannerModal = new bootstrap.Modal("#scanner-modal");
const scannerStatus = document.querySelector("#scanner-status");
const btnOpenScanner = document.querySelector("#btn-open-scanner");
const scanPrompt = document.querySelector("#scan-prompt");
const activeEventContainer = document.querySelector("#active-event-container");

let currentUser;
let currentEvent;
let stream;
let verifying = false;
let html5QrCode = null;
let isScanning = false;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ==========================================
// 2. Helper Functions
// ==========================================
function showMessage(text, type = "danger") {
  let container = document.querySelector('.toast-container');
  
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container position-fixed top-0 end-0 p-4';
    container.style.zIndex = '1055';
    document.body.appendChild(container);
  }

  const id = 'toast-' + Date.now();
  const bgClass = type === 'danger' ? 'text-bg-danger' : (type === 'success' ? 'text-bg-success' : 'text-bg-primary');
  const icon = type === 'danger' ? 'bi-exclamation-triangle' : (type === 'success' ? 'bi-check-circle' : 'bi-info-circle');

  const html = `
    <div id="${id}" class="toast align-items-center ${bgClass} border-0" role="alert" aria-live="assertive" aria-atomic="true">
      <div class="d-flex">
        <div class="toast-body fw-medium">
          <i class="bi ${icon} me-2"></i> ${text}
        </div>
        <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
      </div>
    </div>
  `;
  
  container.insertAdjacentHTML('beforeend', html);
  const toastEl = document.getElementById(id);
  const toast = new bootstrap.Toast(toastEl, { delay: 5000 });
  toast.show();
  
  toastEl.addEventListener('hidden.bs.toast', () => toastEl.remove());
}

function stopCamera() {
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
}

function distanceMeters(aLat, aLng, bLat, bLng) {
  const r = 6371000;
  const rad = (v) => (v * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function headPosition(landmarks) {
  const jaw = landmarks.getJawOutline();
  const nose = landmarks.getNose();
  return -(
    (nose[3].x - (jaw[0].x + jaw[16].x) / 2) / Math.max(1, jaw[16].x - jaw[0].x)
  );
}

// ==========================================
// 3. Logout Logic (Placed First & Wrapped)
// ==========================================
// We wait 100ms to ensure Bootstrap global is fully loaded before attaching events
setTimeout(() => {
  const signOutBtn = document.getElementById('sign-out');
  const signOutMobileBtn = document.getElementById('sign-out-mobile');
  const confirmLogoutBtn = document.getElementById('btn-confirm-logout');

  if (signOutBtn) {
    signOutBtn.onclick = (e) => {
      e.preventDefault();
      new bootstrap.Modal(document.getElementById('logoutModal')).show();
    };
  }
  
  if (signOutMobileBtn) {
    signOutMobileBtn.onclick = (e) => {
      e.preventDefault();
      new bootstrap.Modal(document.getElementById('logoutModal')).show();
    };
  }

  if (confirmLogoutBtn) {
    confirmLogoutBtn.onclick = () => {
      signOut(auth);
    };
  }
}, 100);

// ==========================================
// 4. Data Fetching
// ==========================================
async function loadHistory() {
  const tbody = document.getElementById('history-list');
  const historySection = document.getElementById('history-section');
  
  if (!tbody || !historySection || !currentUser) return; 
  
  try {
    const q = query(
      collection(db, "attendanceLogs"),
      where("userId", "==", currentUser.uid)
    );
    
    const snapshot = await getDocs(q);
    
    const logs = snapshot.docs
      .map(doc => doc.data())
      .sort((a, b) => b.createdAt.toDate() - a.createdAt.toDate());

    if (logs.length === 0) {
      historySection.classList.add('d-none');
      if (scanPrompt) scanPrompt.classList.remove('d-none');
      if (activeEventContainer) activeEventContainer.classList.add('d-none');
      return;
    }

    historySection.classList.remove('d-none');
    if (scanPrompt) scanPrompt.classList.add('d-none'); 

    tbody.innerHTML = logs.map(log => `
      <tr>
        <td class="fw-medium" style="padding: 16px;">${log.eventTitle}</td>
        <td class="text-muted" style="padding: 16px;">
          ${log.createdAt.toDate().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
        </td>
        <td style="padding: 16px;">${log.distanceMeters ?? '—'} m</td>
        <td style="padding: 16px;">
          <span class="badge" style="background: #ecfdf3; color: #027a48; padding: 4px 8px; border-radius: 12px; font-size: 11px;">
            ${log.status === 'success' ? 'Checked In' : 'Flagged'}
          </span>
        </td>
      </tr>
    `).join('');
    
  } catch (error) {
    console.error("Error loading history:", error);
    historySection.classList.remove('d-none');
    tbody.innerHTML = `<tr><td colspan="4" class="text-center py-4 text-danger">
      Failed to load history. <br><small>${error.message}</small>
    </td></tr>`;
  }
}

// ==========================================
// 5. Face Verification Logic
// ==========================================
async function detect() {
  return faceapi
    .detectSingleFace(
      video,
      new faceapi.TinyFaceDetectorOptions({
        inputSize: 320,
        scoreThreshold: 0.55,
      }),
    )
    .withFaceLandmarks()
    .withFaceDescriptor();
}

async function waitFace() {
  for (;;) {
    const face = await detect();
    if (face) return face;
    statusEl.textContent = "No face detected — look at the camera.";
    await sleep(200);
  }
}

async function verifyFace() {
  try {
    const profile = (await getDoc(doc(db, "users", currentUser.uid))).data();
    if (!profile?.faceDescriptor) {
      throw new Error("No enrolled face descriptor");
    }

    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri("/models"),
      faceapi.nets.faceLandmark68Net.loadFromUri("/models"),
      faceapi.nets.faceRecognitionNet.loadFromUri("/models"),
    ]);

    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    video.srcObject = stream;
    await video.play();

    challengeEl.textContent = "Liveness check: Turn your head to your left.";

    const initial = await waitFace();
    const baseline = headPosition(initial.landmarks);

    for (let i = 0; i < 60; i += 1) {
      const face = await detect();

      if (face) {
        const live = headPosition(face.landmarks) < baseline - 0.09;

        if (live) {
          const score = faceapi.euclideanDistance(
            face.descriptor,
            new Float32Array(profile.faceDescriptor),
          );

          if (score >= 0.55) throw new Error("Face does not match enrollment");

          challengeEl.className = "alert alert-success mt-3 mb-2";
          challengeEl.textContent = "Verification successful.";
          statusEl.textContent = "Attendance recorded.";
          stopCamera();
          
          if (scanPrompt) scanPrompt.classList.add('d-none');
          if (activeEventContainer) activeEventContainer.classList.remove('d-none');
          
          document.getElementById('scanned-event-title').textContent = currentEvent.title;
          document.getElementById('scanned-event-meta').innerHTML = `<i class="bi bi-clock me-1"></i> Ends ${currentEvent.endTime.toDate().toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}`;
          
          setTimeout(() => modal.hide(), 700);
          return;
        }
      }
      await sleep(120);
    }

    throw new Error("Liveness action not detected");
  } catch (error) {
    console.error(error);
    challengeEl.className = "alert alert-danger mt-3 mb-2";
    challengeEl.textContent =
      error.message === "Face does not match enrollment"
        ? "Face verification failed."
        : "Verification could not be completed.";
    statusEl.textContent = "Close the window and try again.";
    stopCamera();
  }
}

// ==========================================
// 6. Event Listeners
// ==========================================

document.querySelector("#verify-modal").addEventListener("hidden.bs.modal", () => {
  stopCamera();
  verifying = false;
});

document.querySelector("#verify-modal").addEventListener("shown.bs.modal", () => {
  if (!verifying) {
    verifying = true;
    verifyFace();
  }
});

document.getElementById('btn-final-submit').addEventListener('click', async (e) => {
  const btn = e.target;
  const originalText = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span> Submitting...';

  try {
    const profile = (await getDoc(doc(db, "users", currentUser.uid))).data();

    await addDoc(collection(db, "attendanceLogs"), {
      eventId: currentEvent.id,
      eventTitle: currentEvent.title,
      userId: currentUser.uid,
      studentName: currentUser.displayName || "",
      studentEmail: currentUser.email || "",
      studentSection: "N/A", 
      studentYear: "N/A",
      status: "success",
      distanceMeters: Math.round(currentEvent.distance),
      createdAt: serverTimestamp(),
    });

    showMessage("Attendance successfully submitted!", "success");
    
    if (activeEventContainer) activeEventContainer.classList.add('d-none');
    await loadHistory();

  } catch (error) {
    console.error("Submission error:", error);
    showMessage(`Failed to submit: ${error.message}`, "danger"); 
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalText;
  }
});

btnOpenScanner.addEventListener("click", () => {
  scannerModal.show();
});

document.querySelector("#scanner-modal").addEventListener("shown.bs.modal", async () => {
  if (isScanning) return;
  isScanning = true;

  try {
    if (!html5QrCode) {
      html5QrCode = new Html5Qrcode("qr-reader");
    }

    await html5QrCode.start(
      { facingMode: "environment" },
      { fps: 10, qrbox: { width: 250, height: 250 } },
      async (decodedText) => {
        scannerStatus.textContent = "QR Code detected! Processing...";
        scannerStatus.className = "small text-success mt-3 mb-0 text-center fw-bold";
        
        await html5QrCode.stop();
        isScanning = false;

        try {
          const url = new URL(decodedText);
          const eventId = url.searchParams.get("event");

          if (!eventId) throw new Error("Invalid QR Code. No event ID found.");

          const eventDoc = await getDoc(doc(db, "events", eventId));
          if (!eventDoc.exists()) throw new Error("Event not found in database.");
          
          const eventData = { id: eventDoc.id, ...eventDoc.data() };

          const now = new Date();
          const startTime = eventData.startTime.toDate();
          const endTime = eventData.endTime.toDate();

          if (now < startTime) {
            const formattedTime = startTime.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
            throw new Error(`This event is not open yet. It starts on ${formattedTime}.`);
          }

          if (now > endTime) {
            throw new Error(`This event has already ended.`);
          }

          scannerModal.hide();
          showMessage("Verifying your location...", "info");

          navigator.geolocation.getCurrentPosition(
            (position) => {
              const distance = distanceMeters(
                position.coords.latitude,
                position.coords.longitude,
                eventData.latitude,
                eventData.longitude
              );

              if (distance > eventData.radiusMeters) {
                showMessage(`Out of range: You are ${Math.round(distance)}m away. Must be within ${eventData.radiusMeters}m.`, "danger");
                return; 
              }

              currentEvent = { ...eventData, distance: distance };
              modal.show();

            },
            () => {
              showMessage("Location access denied. You must allow location to check in.", "danger");
            },
            { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
          );

        } catch (error) {
          console.error(error);
          scannerStatus.textContent = error.message;
          scannerStatus.className = "small text-danger mt-3 mb-0 text-center";
          setTimeout(() => scannerModal.hide(), 4000);
        }
      },
      (errorMessage) => {}
    );

  } catch (err) {
    console.error("Camera error:", err);
    scannerStatus.textContent = "Camera permission denied or unavailable.";
    scannerStatus.className = "small text-danger mt-3 mb-0 text-center";
    isScanning = false;
  }
});

document.querySelector("#scanner-modal").addEventListener("hidden.bs.modal", async () => {
  if (html5QrCode && isScanning) {
    try {
      await html5QrCode.stop();
      isScanning = false;
    } catch (err) {
      console.log("Stop error:", err);
    }
  }
  scannerStatus.textContent = "Point your camera at the event's QR code.";
  scannerStatus.className = "small text-secondary mt-3 mb-0 text-center";
});

// ==========================================
// 7. Initialization
// ==========================================
onAuthStateChanged(auth, async (user) => {
  if (!user) return window.location.replace("index.html");
  currentUser = user;

  try {
    const profile = (await getDoc(doc(db, "users", user.uid))).data();
    if (profile?.role === "admin") {
      window.location.replace("dashboard-admin.html");
    } else {
      await loadHistory();
    }
  } catch (error) {
    console.error(error);
  }
});