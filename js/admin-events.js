import { auth, db } from './firebase-config.js';
import { onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { collection, doc, getDoc, getDocs, writeBatch, updateDoc, Timestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const $ = s => document.querySelector(s);
const fmt = x => x?.toDate ? x.toDate().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—';

function esc(v = '—') {
  let e = document.createElement('div');
  e.textContent = v;
  return e.innerHTML;
}

let selectedEventIds = new Set();
let allEventsData = [];
let currentEventLogs = [];
let editMap, editMarker, editCircle;
let filteredEventsData = [];

// --- Generate QR Code ---
function generateQR(event) {
  const qrContainer = $('#qrcode');
  qrContainer.innerHTML = ''; 
  const checkInUrl = `https://verity-attendance.web.app/scan?event=${event.id}`;
  
  new QRCode(qrContainer, {
    text: checkInUrl,
    width: 200,
    height: 200,
    colorDark : "#111827",
    colorLight : "#ffffff",
    correctLevel : QRCode.CorrectLevel.H
  });

  $('#qrModalTitle').textContent = event.title;
  new bootstrap.Modal('#qrModal').show();
}

// --- Render Logs (For search) ---
function renderLogs(logs) {
  $('#rows').innerHTML = logs.length
    ? logs.map(x => `
        <tr>
          <td class="fw-medium">${esc(x.studentName || x.studentEmail)}</td>
          <td>${esc(x.studentSection)}</td>
          <td>${esc(x.studentYear)}</td>
          <td>${fmt(x.createdAt)}</td>
          <td>${x.distanceMeters ?? '—'} m</td>
        </tr>
      `).join('')
    : '<tr><td colspan="5" class="text-center text-muted py-5">No attendance recorded.</td></tr>';
}

// --- Show Event Details ---
async function openEvent(e, wrapperElement) {
  document.querySelectorAll('.event-card-content').forEach(b => b.classList.remove('active'));
  if (wrapperElement) wrapperElement.querySelector('.event-card-content').classList.add('active');

  $('#empty-state').classList.add('d-none');
  $('#active-details').classList.remove('d-none');

  $('#detail-title').textContent = e.title;
  $('#detail-meta').textContent = `${fmt(e.startTime)} – ${fmt(e.endTime)}`;
  $('#attendance-search').value = '';

  $('#rows').innerHTML = '<tr><td colspan="5" class="text-center py-4"><div class="spinner-border spinner-border-sm text-secondary"></div></td></tr>';

  try {
    let logs = (await getDocs(collection(db, 'attendanceLogs')))
      .docs.map(x => x.data())
      .filter(x => x.eventId === e.id)
      .sort((a, b) => b.createdAt.toDate() - a.createdAt.toDate());

    currentEventLogs = logs;
    renderLogs(logs);
  } catch (err) {
    console.error("Error fetching logs:", err);
    $('#rows').innerHTML = `<tr><td colspan="5" class="text-center text-danger py-4">${err.message}</td></tr>`;
  }
}

// --- Search Listener ---
$('#attendance-search').addEventListener('input', (e) => {
  const query = e.target.value.toLowerCase();
  const filtered = currentEventLogs.filter(log => {
    const name = (log.studentName || log.studentEmail || '').toLowerCase();
    const section = (log.studentSection || '').toLowerCase();
    const year = (log.studentYear || '').toLowerCase();
    return name.includes(query) || section.includes(query) || year.includes(query);
  });
  renderLogs(filtered);
});

// --- Open Edit Modal ---
function openEdit(eventData) {
  $('#edit-event-id').value = eventData.id;
  $('#edit-title').value = eventData.title;
  
  const start = eventData.startTime.toDate();
  const end = eventData.endTime.toDate();
  start.setMinutes(start.getMinutes() - start.getTimezoneOffset());
  end.setMinutes(end.getMinutes() - end.getTimezoneOffset());
  
  $('#edit-start').value = start.toISOString().slice(0, 16);
  $('#edit-end').value = end.toISOString().slice(0, 16);
  
  $('#edit-radius').value = eventData.radiusMeters;
  $('#edit-radius-value').textContent = `${eventData.radiusMeters} m`;
  $('#edit-lat').value = eventData.latitude;
  $('#edit-lng').value = eventData.longitude;
  $('#edit-coordinates').textContent = `${eventData.latitude.toFixed(5)}, ${eventData.longitude.toFixed(5)}`;

  const modal = new bootstrap.Modal('#editModal');
  modal.show();

  $('#editModal').addEventListener('shown.bs.modal', () => {
    if (!editMap) {
      editMap = L.map('edit-map').setView([eventData.latitude, eventData.longitude], 16);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(editMap);
      editMap.on('click', e => updateEditPin(e.latlng));
      $('#btn-edit-locate').addEventListener('click', () => {
        navigator.geolocation.getCurrentPosition((pos) => {
          const latlng = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          editMap.flyTo([latlng.lat, latlng.lng], 17);
          updateEditPin(latlng);
        });
      });
    }

    editMap.setView([eventData.latitude, eventData.longitude], 16);
    if (editMarker) editMarker.remove();
    if (editCircle) editCircle.remove();

    editMarker = L.marker([eventData.latitude, eventData.longitude], { draggable: true }).addTo(editMap);
    editCircle = L.circle([eventData.latitude, eventData.longitude], { radius: eventData.radiusMeters, color: '#111827', fillOpacity: 0.1 }).addTo(editMap);

    editMarker.on('dragend', () => updateEditPin(editMarker.getLatLng()));

    setTimeout(() => editMap.invalidateSize(), 300);
  }, { once: true });
}

function updateEditPin(latlng) {
  $('#edit-lat').value = latlng.lat;
  $('#edit-lng').value = latlng.lng;
  $('#edit-coordinates').textContent = `${latlng.lat.toFixed(5)}, ${latlng.lng.toFixed(5)}`;
  if (editMarker) editMarker.setLatLng(latlng);
  if (editCircle) editCircle.setLatLng(latlng);
}

$('#edit-radius').addEventListener('input', (e) => {
  $('#edit-radius-value').textContent = `${e.target.value} m`;
  if (editCircle) editCircle.setRadius(+e.target.value);
});

// --- Save Edited Event ---
$('#btn-save-edit').addEventListener('click', async () => {
  const btn = $('#btn-save-edit');
  btn.disabled = true;
  btn.textContent = 'Saving...';

  try {
    const id = $('#edit-event-id').value;
    const start = new Date($('#edit-start').value);
    const end = new Date($('#edit-end').value);

    if (end <= start) {
      alert("End time must be after start time.");
      return;
    }

    await updateDoc(doc(db, 'events', id), {
      title: $('#edit-title').value,
      startTime: Timestamp.fromDate(start),
      endTime: Timestamp.fromDate(end),
      radiusMeters: +$('#edit-radius').value,
      latitude: +$('#edit-lat').value,
      longitude: +$('#edit-lng').value,
    });

    bootstrap.Modal.getInstance($('#editModal')).hide();
    await load();
    
    const updatedEvent = allEventsData.find(e => e.id === id);
    if (updatedEvent) openEvent(updatedEvent);

  } catch (error) {
    console.error(error);
    alert("Failed to save changes: " + error.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Save Changes';
  }
});

// --- Update Delete Button UI ---
function updateDeleteButton() {
  const count = selectedEventIds.size;
  const btn = $('#btn-delete-selected');
  $('#selected-count').textContent = count;
  if (count > 0) {
    btn.classList.remove('d-none');
  } else {
    btn.classList.add('d-none');
  }
}

// --- Load Events Logic ---
async function load() {
  allEventsData = (await getDocs(collection(db, 'events'))).docs.map(x => ({ id: x.id, ...x.data() }));
  selectedEventIds.clear();
  updateDeleteButton();
  
  filteredEventsData = [...allEventsData]; 
  if ($('#event-search')) $('#event-search').value = '';

  renderEvents();
}

// --- Render Events Function (Extracted for search) ---
function renderEvents() {
  $('#events').innerHTML = filteredEventsData.map(e => {
    const isPast = e.endTime?.toDate() < new Date();
    const badgeClass = isPast ? 'badge-past' : 'badge-active';
    const badgeText = isPast ? 'Past event' : 'Scheduled';

    return `
      <div class="event-card-wrapper" data-id="${e.id}">
        <input type="checkbox" class="form-check-input event-checkbox" data-id="${e.id}">
        <div class="event-card-content flex-grow-1">
          <div class="d-flex justify-content-between align-items-center mb-2">
            <span class="event-title-text">${esc(e.title)}</span>
            <span class="${badgeClass}">${badgeText}</span>
          </div>
          <div class="event-meta-text mb-3">
            ${fmt(e.startTime)} • ${e.radiusMeters} m radius
          </div>
          <div class="d-flex justify-content-end gap-2">
            <button class="btn-edit" data-edit-id="${e.id}">
              <i class="bi bi-pencil"></i> Edit
            </button>
            <button class="btn-qr" data-qr-id="${e.id}">
              <i class="bi bi-qr-code"></i> Generate QR
            </button>
          </div>
        </div>
      </div>
    `;
  }).join('') || '<p class="text-muted">No events found.</p>';

  document.querySelectorAll('.event-checkbox').forEach(cb => {
    if (selectedEventIds.has(cb.dataset.id)) cb.checked = true;
    cb.addEventListener('change', (e) => {
      const id = e.target.dataset.id;
      if (e.target.checked) selectedEventIds.add(id);
      else selectedEventIds.delete(id);
      updateDeleteButton();
    });
  });

  document.querySelectorAll('.event-card-wrapper').forEach(wrapper => {
    wrapper.querySelector('.event-card-content').onclick = (event) => {
      if (event.target.closest('button')) return;
      const eventData = filteredEventsData.find(e => e.id === wrapper.dataset.id);
      openEvent(eventData, wrapper);
    };
  });

  document.querySelectorAll('.btn-edit').forEach(btn => {
    btn.onclick = (event) => {
      event.stopPropagation();
      const eventData = filteredEventsData.find(e => e.id === btn.dataset.editId);
      openEdit(eventData);
    };
  });

  document.querySelectorAll('.btn-qr').forEach(btn => {
    btn.onclick = (event) => {
      event.stopPropagation();
      const eventData = filteredEventsData.find(e => e.id === btn.dataset.qrId);
      generateQR(eventData);
    };
  });
}

// --- Event Search Listener ---
$('#event-search').addEventListener('input', (e) => {
  const query = e.target.value.toLowerCase();
  filteredEventsData = allEventsData.filter(event => 
    event.title.toLowerCase().includes(query)
  );
  renderEvents();
});

// --- Delete Logic ---
$('#btn-delete-selected').addEventListener('click', () => {
  $('#delete-count').textContent = selectedEventIds.size;
  new bootstrap.Modal('#deleteModal').show();
});

$('#btn-confirm-delete').addEventListener('click', async () => {
  const btn = $('#btn-confirm-delete');
  btn.disabled = true;
  btn.textContent = 'Deleting...';

  try {
    const batch = writeBatch(db);
    selectedEventIds.forEach(id => {
      batch.delete(doc(db, 'events', id));
    });
    await batch.commit();

    bootstrap.Modal.getInstance($('#deleteModal')).hide();
    $('#empty-state').classList.remove('d-none');
    $('#active-details').classList.add('d-none');
    await load();

  } catch (error) {
    console.error(error);
    alert("Failed to delete events.");
  } finally {
    btn.disabled = false;
    btn.textContent = 'Yes, Delete';
  }
});

// Auth buttons - Show Modal instead of direct logout
$('#sign-out').onclick = () => new bootstrap.Modal('#logoutModal').show();
if($('#sign-out-mobile')) {
  $('#sign-out-mobile').onclick = () => new bootstrap.Modal('#logoutModal').show();
}

// Handle actual logout from the modal
$('#btn-confirm-logout').onclick = () => {
  signOut(auth);
};

onAuthStateChanged(auth, async u => {
  if (!u) return location.replace('index.html');
  
  try {
    const userSnap = await getDoc(doc(db, 'users', u.uid));
    if (userSnap.data()?.role !== 'admin') return location.replace('dashboard-student.html');
    
    await load();
  } catch (error) {
    console.error("Initialization error:", error);
    document.getElementById('events').innerHTML = `
      <div class="alert alert-danger m-3">
        <strong>Error loading events:</strong><br>
        ${error.message}
      </div>
    `;
  }
});

// --- Export Logic ---
$('#export-pdf').addEventListener('click', () => {
  if (!currentEventLogs.length) {
    alert("No attendance data to export.");
    return;
  }

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  
  // Get current event details
  const eventTitle = $('#detail-title').textContent;
  const eventMeta = $('#detail-meta').textContent;

  // Header
  doc.setFontSize(18);
  doc.text("Attendance Report", 14, 22);
  doc.setFontSize(12);
  doc.setTextColor(100);
  doc.text(`Event: ${eventTitle}`, 14, 32);
  doc.text(`Date: ${eventMeta}`, 14, 38);

  // Table Data
  const tableColumn = ["Name", "Group/Dept", "Role/Year", "Check-in", "Distance"];
  const tableRows = currentEventLogs.map(log => [
    log.studentName || log.studentEmail,
    log.studentSection || "N/A",
    log.studentYear || "N/A",
    fmt(log.createdAt),
    (log.distanceMeters ?? '—') + " m"
  ]);

  // Generate Table
  doc.autoTable({
    head: [tableColumn],
    body: tableRows,
    startY: 45,
    theme: 'grid',
    styles: { fontSize: 10, cellPadding: 3 },
    headStyles: { fillColor: [17, 24, 39] } // Dark header
  });

  doc.save(`${eventTitle.replace(/\s+/g, '_')}_Attendance.pdf`);
});

$('#export-excel').addEventListener('click', () => {
  if (!currentEventLogs.length) {
    alert("No attendance data to export.");
    return;
  }

  const eventTitle = $('#detail-title').textContent;
  const eventMeta = $('#detail-meta').textContent;

  // Prepare data for Excel
  const data = currentEventLogs.map(log => ({
    "Name": log.studentName || log.studentEmail,
    "Group/Dept": log.studentSection || "N/A",
    "Role/Year": log.studentYear || "N/A",
    "Check-in Time": fmt(log.createdAt),
    "Distance (m)": log.distanceMeters ?? '—'
  }));

  // Create workbook
  const ws = XLSX.utils.json_to_sheet(data);
  
  // Set column widths
  ws['!cols'] = [
    { wch: 25 }, // Name
    { wch: 15 }, // Section
    { wch: 15 }, // Year
    { wch: 25 }, // Check-in Time
    { wch: 15 }  // Distance
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Attendance");

  // Save file
  XLSX.writeFile(wb, `${eventTitle.replace(/\s+/g, '_')}_Attendance.xlsx`);
});