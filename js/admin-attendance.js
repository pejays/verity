import { auth, db } from "./firebase-config.js";
import {
  onAuthStateChanged,
  signOut,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (s) => document.querySelector(s);

const fmt = (x) =>
  x?.toDate
    ? x.toDate().toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
    : "—";

function esc(v = "—") {
  let e = document.createElement("div");
  e.textContent = v;
  return e.innerHTML;
}

// ==========================================
// 1. AUTH & LOGOUT LOGIC (Safely wrapped)
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  const signOutBtn = document.getElementById('sign-out');
  const signOutMobileBtn = document.getElementById('sign-out-mobile');
  const confirmLogoutBtn = document.getElementById('btn-confirm-logout');

  if (signOutBtn) {
    signOutBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const modal = new bootstrap.Modal(document.getElementById('logoutModal'));
      modal.show();
    });
  }
  
  if (signOutMobileBtn) {
    signOutMobileBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const modal = new bootstrap.Modal(document.getElementById('logoutModal'));
      modal.show();
    });
  }

  if (confirmLogoutBtn) {
    confirmLogoutBtn.addEventListener('click', () => {
      signOut(auth);
    });
  }
});

onAuthStateChanged(auth, async (u) => {
  if (!u) return location.replace("index.html");

  const userSnap = await getDoc(doc(db, "users", u.uid));
  const role = userSnap.data()?.role;

  if (role !== "admin") return location.replace("dashboard-student.html");

  const s = await getDocs(
    query(
      collection(db, "attendanceLogs"),
      orderBy("createdAt", "desc"),
      limit(100),
    ),
  );

  $("#records").innerHTML =
    s.docs
      .map((d) => {
        let x = d.data();
        return `
      <tr>
        <td class="fw-medium">${esc(x.studentName || x.studentEmail)}</td>
        <td>${esc(x.eventTitle)}</td>
        <td>${esc(x.studentSection)}</td>
        <td>${esc(x.studentYear)}</td>
        <td class="text-muted">${fmt(x.createdAt)}</td>
        <td><span class="badge-status">${x.distanceMeters ?? "—"} m</span></td>
      </tr>
    `;
      })
      .join("") ||
    '<tr><td colspan="6" class="text-center text-muted py-5">No attendance records yet.</td></tr>';
});