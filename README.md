# Verity: Smart Anti-Cheating Attendance System

## 📖 Project Overview
**Verity** is a web-based attendance management system designed to eliminate proxy attendance (buddy punching) and streamline event check-ins. Traditional attendance methods are time-consuming and vulnerable to fraud. Verity solves this by combining **GPS location validation** with **AI-powered facial verification** (liveness detection) to ensure that the person checking in is physically present at the designated location.

**Live Deployment:** [https://verity-three-sandy.vercel.app/](https://verity-three-sandy.vercel.app/)

## 🎯 Target Users
- **Administrators (Instructors/Event Managers):** Create attendance events, set allowed geographic radiuses, monitor live check-ins, and export reports.
- **Users (Students/Attendees):** Register their profile, enroll their facial biometrics, and check in to active events by scanning a QR code.

## ✨ Core Features
1. **User Authentication & Authorization:** Secure Google Sign-In for both Admins and Users, with role-based routing.
2. **Smart Attendance Logging:** Validates the user's GPS location against the event's predefined radius before allowing a check-in.
3. **AI Facial Verification:** Uses `face-api.js` to capture a live face, perform a liveness challenge (head turn), and compare the 128-D face descriptor against the user's enrolled profile to prevent spoofing.
4. **QR Code Generation & Scanning:** Admins generate unique QR codes for events; users scan them using their device's camera to initiate the check-in process.
5. **Admin Dashboard:** Full CRUD operations for events (Create, Read, Update, Delete). Includes a real-time map with geolocation search and a live attendance record viewer.
6. **Reports & Analytics:** Export attendance logs to **PDF** and **Excel** formats for offline record-keeping.

## 🛠️ Technologies Used
- **Frontend:** HTML5, CSS3, Vanilla JavaScript (ES6 Modules), Bootstrap 5, Bootstrap Icons.
- **Backend / Database:** Firebase (Firestore NoSQL database, Firebase Authentication).
- **AI / Machine Learning:** `@vladmandic/face-api` (runs entirely in the browser).
- **Mapping:** Leaflet.js with OpenStreetMap, Nominatim API (for geocoding search).
- **Libraries:** `html5-qrcode` (QR scanning), `qrcodejs` (QR generation), `jsPDF` & `SheetJS` (exports).
- **Deployment:** Vercel.
- **Version Control:** GitHub.

## 🗄️ Database / Data Model
The application uses Firebase Firestore with the following structure:

1. **`users` Collection**
   - Stores user profiles: `email`, `displayName`, `role` ('admin' or 'student'), `faceDescriptor` (array of 128 floats), `faceEnrolled` (boolean).
2. **`events` Collection**
   - Stores event details: `title`, `latitude`, `longitude`, `radiusMeters`, `startTime`, `endTime`, `createdBy`.
3. **`attendanceLogs` Collection**
   - Stores the actual check-ins: `eventId`, `eventTitle`, `userId`, `studentName`, `studentEmail`, `status`, `distanceMeters`, `createdAt`.

## 🚀 How to Run Locally
Since this is a static web application, no build step or package installation is required.

1. Clone this repository:
   ```bash
   git clone https://github.com/pejays/verity.git