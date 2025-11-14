let map, service, infowindow;
let markers = [];
let selectedHospital = null;
let selectedDoctor = null;
let selectedSlot = null;

// CONFIG
const DOCTORS_PER_HOSPITAL = 3;
const DOCTOR_SEARCH_RADIUS = 1000; // meters for doctor search around hospital
const CONCURRENCY_LIMIT = 4; // how many Places calls run parallel (tune as needed)
const DOCTOR_FETCH_TIMEOUT = 7000; // ms

// Simple in-memory caches
const placeDetailsCache = new Map(); // placeId -> details
const doctorSearchCache = new Map(); // hospitalPlaceId -> array of doctor place objects

// tiny concurrency queue for async tasks
function createQueue(limit) {
  let active = 0;
  const queue = [];
  function runNext() {
    if (active >= limit || queue.length === 0) return;
    active++;
    const { fn, resolve } = queue.shift();
    fn().then(res => {
      resolve(res);
    }).catch(err => {
      resolve(Promise.reject(err));
    }).finally(() => {
      active--;
      runNext();
    });
  }
  return {
    add: (fn) => new Promise((resolve) => {
      queue.push({ fn, resolve });
      runNext();
    })
  };
}
const placesQueue = createQueue(CONCURRENCY_LIMIT);

// promisified places calls with simple timeout
function withTimeout(promise, ms = DOCTOR_FETCH_TIMEOUT) {
  return Promise.race([
    promise,
    new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))
  ]);
}
function nearbySearchAsync(request) {
  return new Promise((resolve, reject) => {
    try {
      service.nearbySearch(request, (results, status) => {
        if (status === google.maps.places.PlacesServiceStatus.OK) resolve(results || []);
        else if (status === google.maps.places.PlacesServiceStatus.ZERO_RESULTS) resolve([]);
        else reject(new Error('nearbySearch failed: ' + status));
      });
    } catch (err) {
      reject(err);
    }
  });
}
function textSearchAsync(request) {
  return new Promise((resolve, reject) => {
    try {
      service.textSearch(request, (results, status) => {
        if (status === google.maps.places.PlacesServiceStatus.OK) resolve(results || []);
        else if (status === google.maps.places.PlacesServiceStatus.ZERO_RESULTS) resolve([]);
        else reject(new Error('textSearch failed: ' + status));
      });
    } catch (err) {
      reject(err);
    }
  });
}
function getPlaceDetailsAsync(placeId, fields = ['name','formatted_phone_number','website','vicinity','geometry','photos']) {
  return new Promise((resolve, reject) => {
    try {
      service.getDetails({ placeId, fields }, (place, status) => {
        if (status === google.maps.places.PlacesServiceStatus.OK) resolve(place || null);
        else reject(new Error('getDetails failed: ' + status));
      });
    } catch (err) {
      reject(err);
    }
  });
}

// --- UI helpers ---
function showHospitalCardSkeleton(container, place, index) {
  const card = document.createElement('div');
  card.className = 'hospital-card';
  const photo = place.photos ? place.photos[0].getUrl({ maxWidth: 250, maxHeight: 150 }) : 'https://via.placeholder.com/250x150.png?text=Hospital';
  card.innerHTML = `
    <img src="${photo}" alt="${place.name}">
    <div class="hospital-card-body">
      <h5>${place.name}</h5>
      <p class="vicinity"><i class="fas fa-map-marker-alt"></i> ${place.vicinity || ''}</p>
      <p class="phone"><i class="fas fa-phone"></i> Loading...</p>
      <div class="doctor-list">Loading doctors...</div>
    </div>
  `;
  container.appendChild(card);
  return card;
}

function renderDoctorButtonsInto(containerEl, doctors, hospitalPlace, hospitalContact) {
  containerEl.innerHTML = '';
  if (!doctors || !doctors.length) {
    containerEl.innerHTML = `<div>No doctors found nearby. <button class="retry-doctors">Retry</button></div>`;
    const b = containerEl.querySelector('.retry-doctors');
    if (b) b.addEventListener('click', () => fetchDoctorsForHospital(hospitalPlace, containerEl, hospitalContact, true));
    return;
  }
  doctors.forEach(docPlace => {
    const btn = document.createElement('button');
    btn.className = 'doctor-btn';
    btn.textContent = docPlace.name || 'Doctor';
    btn.addEventListener('click', async () => {
      // Lazy fetch full details only on click — huge speedup
      const details = await fetchPlaceDetailsCached(docPlace.place_id || docPlace.placeId || docPlace.place_id);
      const contact = {
        phone: details?.formatted_phone_number || hospitalContact?.phone || '',
        email: details?.website ? '' : (hospitalContact?.email || '')
      };
      selectDoctor(hospitalPlace, details || docPlace, contact);
    });
    containerEl.appendChild(btn);
  });
}

// --- caching + fetch helpers ---
async function fetchPlaceDetailsCached(placeId) {
  if (!placeId) return null;
  if (placeDetailsCache.has(placeId)) return placeDetailsCache.get(placeId);
  // enqueue the getDetails call to respect concurrency limit
  try {
    const details = await placesQueue.add(() => withTimeout(getPlaceDetailsAsync(placeId)));
    placeDetailsCache.set(placeId, details);
    return details;
  } catch (err) {
    console.warn('getDetails failed for', placeId, err);
    return null;
  }
}

// Fetch doctors around hospital and update its .doctor-list element
async function fetchDoctorsForHospital(hospitalPlace, doctorListEl, hospitalContact, force = false) {
  if (!hospitalPlace || !hospitalPlace.geometry || !hospitalPlace.geometry.location) {
    doctorListEl.innerHTML = 'No location for hospital.';
    return;
  }
  const cacheKey = hospitalPlace.place_id || hospitalPlace.placeId || hospitalPlace.id || hospitalPlace.name;
  if (!force && doctorSearchCache.has(cacheKey)) {
    renderDoctorButtonsInto(doctorListEl, doctorSearchCache.get(cacheKey), hospitalPlace, hospitalContact);
    return;
  }

  doctorListEl.innerHTML = 'Searching doctors...';
  let candidates = [];
  try {
    // Use queue to control how many Places calls run in parallel
    candidates = await placesQueue.add(() => withTimeout(nearbySearchAsync({
      location: hospitalPlace.geometry.location,
      radius: DOCTOR_SEARCH_RADIUS,
      keyword: 'doctor',
      type: ['health']
    })));
    // if none, try a broader textSearch (also inside queue)
    if (!candidates.length) {
      candidates = await placesQueue.add(() => withTimeout(textSearchAsync({
        query: `${hospitalPlace.name} doctor`,
        location: hospitalPlace.geometry.location,
        radius: 2000
      })));
    }
  } catch (err) {
    console.warn('Doctor search error for', hospitalPlace.name, err);
    candidates = [];
  }

  // Filter for uniqueness and limit count
  const used = new Set();
  const selected = [];
  for (const c of candidates) {
    const n = (c && c.name) ? c.name.trim() : '';
    if (!n) continue;
    if (used.has(n)) continue;
    used.add(n);
    selected.push(c);
    if (selected.length >= DOCTORS_PER_HOSPITAL) break;
  }

  // fallback synthetic entry if still none
  if (!selected.length) {
    const synthetic = { name: `${hospitalPlace.name} Clinic`, place_id: hospitalPlace.place_id || hospitalPlace.placeId };
    selected.push(synthetic);
  }

  doctorSearchCache.set(cacheKey, selected);
  renderDoctorButtonsInto(doctorListEl, selected, hospitalPlace, hospitalContact);
}

// --- main flow ---
function initMap() {
  if (!navigator.geolocation) { alert('Geolocation not available'); return; }
  navigator.geolocation.getCurrentPosition(async pos => {
    const userLoc = new google.maps.LatLng(pos.coords.latitude, pos.coords.longitude);
    map = new google.maps.Map(document.getElementById('map'), { center: userLoc, zoom: 13 });
    new google.maps.Marker({
      position: userLoc,
      map,
      title: 'Your Location',
      icon: 'https://maps.google.com/mapfiles/ms/icons/blue-dot.png'
    });
    infowindow = new google.maps.InfoWindow();
    service = new google.maps.places.PlacesService(map);

    // Immediate render: show hospital cards quickly using nearbySearch
    service.nearbySearch({ location: userLoc, radius: 5000, type: ['hospital'] }, async (results, status) => {
      if (status !== google.maps.places.PlacesServiceStatus.OK) {
        console.warn('Nearby hospitals status', status);
        alert('No hospitals found or Places error. Check console.');
        return;
      }
      const container = document.getElementById('hospitalCards');
      if (!container) return;
      container.innerHTML = '';

      // Render skeleton cards immediately, then fetch doctors in background per card
      for (let i = 0; i < results.length; i++) {
        const place = results[i];
        createMarker(place);
        const contact = { phone: `+91 90000${1000 + i}`, email: `contact${i}@${(place.name||'hospital').replace(/\s+/g,'').toLowerCase()}.com` };
        const card = showHospitalCardSkeleton(container, place, i);
        const doctorListEl = card.querySelector('.doctor-list');
        // start async fetch but don't block rendering of other cards
        fetchDoctorsForHospital(place, doctorListEl, contact).catch(err => {
          console.error('fetchDoctorsForHospital error', err);
          if (doctorListEl) doctorListEl.innerHTML = 'Error loading doctors.';
        });
      }
    });
  }, err => {
    console.error('geo error', err);
    alert('Enable GPS to use this feature.');
  });
}

function createMarker(place) {
  if (!place || !place.geometry || !place.geometry.location) return;
  const marker = new google.maps.Marker({
    map,
    position: place.geometry.location,
    animation: google.maps.Animation.DROP
  });
  markers.push(marker);
  marker.addListener('click', () => {
    map.setCenter(place.geometry.location);
    map.setZoom(15);
  });
}

function clearMarkers() {
  markers.forEach(m => m.setMap(null));
  markers = [];
}

function selectDoctor(hospital, doctorPlace, contact) {
  selectedHospital = hospital;
  selectedDoctor = doctorPlace;
  selectedSlot = null;
  const details = document.getElementById('appointmentDetails');
  const summary = document.getElementById('appointmentSummary');
  if (details) details.style.display = 'block';
  if (!summary) return;

  const photo = (doctorPlace && doctorPlace.photos && doctorPlace.photos[0]) ?
    doctorPlace.photos[0].getUrl({ maxWidth: 250, maxHeight: 150 }) :
    (hospital.photos ? hospital.photos[0].getUrl({ maxWidth: 250, maxHeight: 150 }) : 'https://via.placeholder.com/250x150.png?text=Appointment');

  const docName = doctorPlace && (doctorPlace.name || doctorPlace.formatted_address) ? (doctorPlace.name || doctorPlace.formatted_address) : 'Doctor';
  const docPhone = (contact && contact.phone) ? contact.phone : '';
  const docEmail = (contact && contact.email) ? contact.email : '';

  summary.innerHTML = `
    <img src="${photo}" width="100%" alt="${docName}">
    <h5>${hospital.name}</h5>
    <p><i class="fas fa-map-marker-alt"></i> ${hospital.vicinity || ''}</p>
    <p><i class="fas fa-user-md"></i> ${docName}</p>
    <p><i class="fas fa-phone"></i> ${docPhone}</p>
    <p><i class="fas fa-envelope"></i> ${docEmail}</p>
    <label>Select Time Slot:</label>
    <select id="timeSlot" class="form-control mt-1">
      <option value="">--Choose--</option>
      <option>10:00 AM - 11:00 AM</option>
      <option>11:30 AM - 12:30 PM</option>
      <option>2:00 PM - 3:00 PM</option>
      <option>4:00 PM - 5:00 PM</option>
    </select>
  `;
  const ts = document.getElementById('timeSlot');
  if (ts) ts.onchange = e => selectedSlot = e.target.value;
}

document.getElementById('confirmBtn')?.addEventListener('click', () => {
  if (!selectedSlot) { alert('Please select a time slot.'); return; }
  const summary = document.getElementById('appointmentSummary');
  if (summary && !summary.querySelector('.confirmed-note')) {
    summary.innerHTML += `<p class="confirmed-note" style="color:green; font-weight:600;">✅ Appointment confirmed for ${selectedSlot}</p>`;
    startCountdown(120);
  }
});

function startCountdown(minutes) {
  let time = minutes * 60;
  const timerEl = document.getElementById('timer');
  if (timerEl) timerEl.style.display = 'block';
  const interval = setInterval(() => {
    let min = Math.floor(time / 60);
    let sec = time % 60;
    if (timerEl) timerEl.textContent = `Time until visit: ${min}m ${sec}s`;
    time--;
    if (time < 0) clearInterval(interval);
  }, 1000);
}

document.getElementById('searchBtn')?.addEventListener('click', () => {
  const q = document.getElementById('place-input')?.value.trim();
  if (!q) return alert('Enter hospital or location');
  const request = { query: q, location: map.getCenter(), radius: 5000 };
  service.textSearch(request, (results, status) => {
    if (status === google.maps.places.PlacesServiceStatus.OK) {
      // clear caches if user explicitly searches new location
      doctorSearchCache.clear();
      placeDetailsCache.clear();
      clearMarkers();
      const container = document.getElementById('hospitalCards');
      container.innerHTML = '';
      // render cards similarly to initMap flow
      for (let i = 0; i < results.length; i++) {
        const place = results[i];
        createMarker(place);
        const contact = { phone: `+91 90000${1000 + i}`, email: `contact${i}@${(place.name||'hospital').replace(/\s+/g,'').toLowerCase()}.com` };
        const card = showHospitalCardSkeleton(container, place, i);
        const doctorListEl = card.querySelector('.doctor-list');
        fetchDoctorsForHospital(place, doctorListEl, contact).catch(err => {
          if (doctorListEl) doctorListEl.innerHTML = 'Error loading doctors.';
          console.error(err);
        });
      }
    } else {
      alert('No results found or Places error. Check console.');
      console.warn('textSearch status', status);
    }
  });
});
