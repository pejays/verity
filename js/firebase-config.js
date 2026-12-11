// js/firebase-config.js

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCKlW4wUTcvaV5gsIDbM_ooPIt3E2XEI2E",
  authDomain: "verity-attendance.firebaseapp.com",
  projectId: "verity-attendance",
  storageBucket: "verity-attendance.firebasestorage.app",
  messagingSenderId: "843039961527",
  appId: "1:843039961527:web:8bb9109d42e5fa29b73832",
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const googleProvider = new GoogleAuthProvider();
