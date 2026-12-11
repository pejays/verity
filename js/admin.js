import { auth, db } from './firebase-config.js';
import { onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { addDoc, collection, doc, getDoc, serverTimestamp, Timestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const $ = s => document.querySelector(s);

// ==========================================
// 1. AUTH & LOGOUT LOGIC (Safely wrapped)
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  const signOutBtn = document.getElementById('sign-out');
  const signOutMobileBtn = document.getElementById('sign-out-mobile');
  const confirmLogoutBtn = document.getElementById('btn-confirm-logout');

  // Attach logout modal triggers
  if (signOutBtn) {
    signOutBtn.addEventListener('click', (e) => {
      e.preventDefault(); // STOP any default behavior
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

  // Handle actual logout
  if (confirmLogoutBtn) {
    confirmLogoutBtn.addEventListener('click', () => {
      signOut(auth);
    });
  }
});

onAuthStateChanged(auth, async u => {
  if (!u) return location.replace('index.html');
  const userSnap = await getDoc(doc(db, 'users', u.uid));
  if (userSnap.data()?.role !== 'admin') {
    location.replace('dashboard-student.html');
  }
});

let map, marker, circle;

// --- Map Logic ---
function pin(p) {
  $('#latitude').value = p.lat;
  $('#longitude').value = p.lng;
  $('#coordinates').textContent = `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;

  if (!marker) {
    marker = L.marker(p, { draggable: true }).addTo(map);
    marker.on('dragend', () => pin(marker.getLatLng()));
  } else {
    marker.setLatLng(p);
  }

  if (!circle) {
    circle = L.circle(p, { radius: +$('#radius').value, color: '#111827', fillOpacity: 0.1 }).addTo(map);
  } else {
    circle.setLatLng(p);
  }
}

$('#radius').oninput = () => {
  $('#radius-value').textContent = `${$('#radius').value} m`;
  circle?.setRadius(+$('#radius').value);
};

// --- Date Validation ---
// Set minimum start date to now
const now = new Date();
now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
$('#start').min = now.toISOString().slice(0, 16);
$('#end').min = now.toISOString().slice(0, 16);

// Ensure end date is always after start date
$('#start').addEventListener('change', (e) => {
  const startDate = e.target.value;
  if (startDate) {
    $('#end').min = startDate;
    // If end date is already set and is before new start, clear it
    if ($('#end').value && $('#end').value <= startDate) {
      $('#end').value = '';
    }
  }
});

// --- Form Submission ---
$('#event-form').onsubmit = async e => {
  e.preventDefault();

  if (!$('#latitude').value) {
    // Replace with a custom alert or toast for better UX
    alert('Please select a location on the map.');
    return;
  }

  let start = new Date($('#start').value);
  let end = new Date($('#end').value);
  
  if (end <= start) {
    alert('End time must be after start time.');
    return;
  }

  const submitBtn = e.target.querySelector('button[type="submit"]');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Creating...';

  try {
    await addDoc(collection(db, 'events'), {
      title: e.target.title.value,
      latitude: +$('#latitude').value,
      longitude: +$('#longitude').value,
      radiusMeters: +$('#radius').value,
      startTime: Timestamp.fromDate(start),
      endTime: Timestamp.fromDate(end),
      createdAt: serverTimestamp(),
      createdBy: auth.currentUser.uid
    });

    // Show Toast Notification
    if (typeof bootstrap !== 'undefined') {
      const toast = new bootstrap.Toast($('#successToast'));
      toast.show();
    } else {
      // Fallback if Bootstrap JS fails to load
      alert('Event created successfully!');
    }
    
    // Reset form
    e.target.reset();
    $('#coordinates').textContent = 'Click map to drop a pin';
    $('#radius-value').textContent = '100 m';
    marker?.remove();
    circle?.remove();
    marker = null;
    circle = null;

  } catch (error) {
    console.error(error);
    alert("Failed to create event.");
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Create schedule';
  }
};

// Auth buttons - Show Modal instead of direct logout
$('#sign-out').onclick = () => new bootstrap.Modal('#logoutModal').show();
if($('#sign-out-mobile')) {
  $('#sign-out-mobile').onclick = () => new bootstrap.Modal('#logoutModal').show();
}

// Handle actual logout from the modal
$('#btn-confirm-logout').onclick = () => {
  signOut(auth);
};

map = L.map('event-map').setView([7.1907, 125.4553], 12); // Default to Davao region
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; OpenStreetMap'
}).addTo(map);

map.on('click', e => pin(e.latlng));

// --- Map Search Logic (Autocomplete) ---
const searchInput = $('#map-search');
const suggestionsBox = $('#search-suggestions');
const searchSpinner = $('#search-spinner');
let searchTimeout;

searchInput.addEventListener('input', (e) => {
  const query = e.target.value.trim();
  
  // Clear previous timeout
  clearTimeout(searchTimeout);
  
  // Hide suggestions immediately when typing again
  suggestionsBox.classList.remove('active');

  // Hide if empty
  if (query.length < 3) {
    searchSpinner.classList.add('d-none');
    return;
  }

  // Show loading spinner immediately
  searchSpinner.classList.remove('d-none');

  // Debounce API call (wait 500ms after user stops typing)
  searchTimeout = setTimeout(async () => {
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5&addressdetails=1`);
      const data = await res.json();
      
      // Hide spinner once data is received
      searchSpinner.classList.add('d-none');

      if (data && data.length > 0) {
        suggestionsBox.innerHTML = data.map(place => {
          const mainName = place.name || place.display_name.split(',')[0];
          const subName = place.display_name;
          
          return `
            <div class="suggestion-item" data-lat="${place.lat}" data-lon="${place.lon}">
              <div class="suggestion-title">${mainName}</div>
              <div class="suggestion-subtitle">${subName}</div>
            </div>
          `;
        }).join('');
        
        suggestionsBox.classList.add('active');

        // Attach click listeners
        document.querySelectorAll('.suggestion-item').forEach(item => {
          item.addEventListener('click', () => {
            const lat = parseFloat(item.dataset.lat);
            const lon = parseFloat(item.dataset.lon);
            const displayName = item.querySelector('.suggestion-title').innerText;
            
            searchInput.value = displayName;
            map.flyTo([lat, lon], 16);
            pin({ lat, lng: lon });
            
            suggestionsBox.classList.remove('active');
          });
        });
      } else {
        suggestionsBox.innerHTML = '<div class="suggestion-item text-muted">No results found.</div>';
        suggestionsBox.classList.add('active');
      }
    } catch (error) {
      console.error("Search error:", error);
      searchSpinner.classList.add('d-none'); // Ensure spinner hides on error
    }
  }, 500);
});

// Hide suggestions when clicking outside
document.addEventListener('click', (e) => {
  if (!e.target.closest('.search-wrapper')) {
    suggestionsBox.classList.remove('active');
  }
});

// --- Geolocation Logic ---
$('#btn-locate').addEventListener('click', () => {
  if (!navigator.geolocation) {
    return alert("Geolocation is not supported by your browser.");
  }
  
  const btn = $('#btn-locate');
  btn.innerHTML = '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>';
  
  navigator.geolocation.getCurrentPosition(
    (position) => {
      const lat = position.coords.latitude;
      const lng = position.coords.longitude;
      
      map.flyTo([lat, lng], 17);
      pin({ lat, lng });
      btn.innerHTML = '<i class="bi bi-crosshair"></i>';
    },
    (error) => {
      alert("Unable to retrieve your location.");
      btn.innerHTML = '<i class="bi bi-crosshair"></i>';
    },
    { enableHighAccuracy: true }
  );
});

onAuthStateChanged(auth, async u => {
  if (!u) return location.replace('index.html');
  const userSnap = await getDoc(doc(db, 'users', u.uid));
  if (userSnap.data()?.role !== 'admin') {
    location.replace('dashboard-student.html');
  }
});