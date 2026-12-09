// VictorEats - Tab switching, Leaflet map, and inline editing

let map = null;
let mapInitialized = false;
let mapMarkers = [];

const WORKER = 'https://victoreats-edit.vchen2120.workers.dev';

// ---- Tab switching ----

function showTab(tab) {
  var tabs = ['serious', 'experiences', 'map', 'wishlist', 'recipes'];
  tabs.forEach(function(t) {
    document.getElementById('view-' + t).style.display = t === tab ? 'block' : 'none';
    document.getElementById('tab-' + t + '-btn').classList.toggle('active', t === tab);
  });

  if (tab === 'map') {
    if (!mapInitialized) {
      initMap();
    } else {
      map.invalidateSize();
    }
  }
}

// ---- Leaflet map ----

function makeIcon(color) {
  return L.icon({
    iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-' + color + '.png',
    shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
    iconSize: [25, 41],
    iconAnchor: [12, 41],
    popupAnchor: [1, -34],
    shadowSize: [41, 41]
  });
}

var redIcon = null;
var greenIcon = null;

function initMap() {
  map = L.map('map').setView([37.43, -121.9], 11);
  redIcon = makeIcon('red');
  greenIcon = makeIcon('green');

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19
  }).addTo(map);

  mapInitialized = true;

  fetch('/index.json')
    .then(function(res) { return res.json(); })
    .then(function(data) {
      var bounds = [];
      data.forEach(function(item) {
        if (item.lat && item.lng) {
          var icon = item.kind === 'experience' ? greenIcon : redIcon;
          var marker = L.marker([item.lat, item.lng], { icon: icon }).addTo(map);

          var popupHtml = '<div style="max-width:220px;">';
          if (item.image) {
            popupHtml += '<img src="' + item.image + '" style="width:100%;height:120px;object-fit:cover;border-radius:4px;margin-bottom:8px;">';
          }
          popupHtml += '<strong>' + item.title + '</strong>';
          if (item.address) {
            var escaped = item.address.replace(/'/g, "\\'");
            popupHtml += '<p style="font-size:0.8rem;color:#666;margin:4px 0 2px;">' + item.address + ' <button onclick="navigator.clipboard.writeText(\'' + escaped + '\');this.textContent=\'Copied!\';setTimeout(function(){this.textContent=\'Copy\';}.bind(this),1500)" style="font-size:0.7rem;padding:1px 6px;border:1px solid #ccc;border-radius:3px;background:#f8f8f8;cursor:pointer;margin-left:4px;">Copy</button></p>';
          }
          if (item.review) {
            var clean = item.review.replace(/&amp;/g, '&');
            popupHtml += '<p style="font-size:0.85rem;margin:6px 0;">' + clean + '</p>';
          }
          popupHtml += '<a href="' + item.permalink + '" style="font-size:0.8rem;">Read more</a>';
          popupHtml += '</div>';

          marker.bindPopup(popupHtml);
          marker._kind = item.kind;
          mapMarkers.push(marker);
          bounds.push([item.lat, item.lng]);
        }
      });

      if (bounds.length > 0) {
        map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
      }
    })
    .catch(function(err) {
      console.error('Failed to load restaurant data:', err);
    });
}

// ---- Edit / Delete ----

function openEdit(slug) {
  var data = postData[slug];
  if (!data) { alert('Post not found'); return; }

  var isExp = data.section === 'experiences';
  document.getElementById('edit-modal-title').textContent = isExp ? 'Edit Experience' : 'Edit Post';
  document.getElementById('edit-address-label').textContent = isExp ? 'Address (optional)' : 'Address';
  document.getElementById('edit-slug').value = slug;
  document.getElementById('edit-title').value = data.title;
  document.getElementById('edit-address').value = data.address;
  document.getElementById('edit-review').value = data.review.trim();
  document.getElementById('edit-save-btn').disabled = false;
  document.getElementById('edit-delete-btn').disabled = false;
  document.getElementById('edit-modal').style.display = 'flex';
}

function closeEdit() {
  document.getElementById('edit-modal').style.display = 'none';
}

async function saveEdit() {
  var slug = document.getElementById('edit-slug').value;
  var title = document.getElementById('edit-title').value;
  var address = document.getElementById('edit-address').value;
  var review = document.getElementById('edit-review').value;
  var image = postData[slug].image;
  var date = postData[slug].date;
  var lat = postData[slug].lat;
  var lng = postData[slug].lng;
  var section = postData[slug].section || 'posts';
  var isExp = section === 'experiences';

  var addressChanged = address !== postData[slug].address;
  var coordsMissing = !lat || !lng;
  var saveBtn = document.getElementById('edit-save-btn');
  saveBtn.disabled = true;

  try {
    // An experience may legitimately have no address — don't geocode or abort on that.
    if (!address.trim()) {
      lat = 0;
      lng = 0;
    } else if (addressChanged || coordsMissing) {
      saveBtn.textContent = 'Geocoding...';
      var geoRes = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(address), {
        headers: { 'User-Agent': 'VictorEats/1.0' }
      });
      var geoResults = await geoRes.json();
      if (!geoResults.length) {
        if (isExp) {
          // An experience is worth keeping even without a map pin.
          lat = 0;
          lng = 0;
        } else {
          alert('Could not geocode this address. Save aborted — try a more specific address (street + city + state).');
          return;
        }
      } else {
        lat = parseFloat(geoResults[0].lat);
        lng = parseFloat(geoResults[0].lon);
      }
    }

    saveBtn.textContent = 'Saving...';

    var md = '---\n'
      + 'title: "' + title.replace(/"/g, '\\"') + '"\n'
      + 'date: ' + date + '\n'
      + 'draft: false\n'
      + 'address: "' + address.replace(/"/g, '\\"') + '"\n'
      + 'lat: ' + lat + '\n'
      + 'lng: ' + lng + '\n'
      + 'image: "' + image + '"\n';
    if (!isExp) {
      // Every surviving eat is a serious eat; keep the field so nothing downstream breaks.
      md += 'serious: ' + (postData[slug].serious !== false) + '\n';
      // Round-trip the region/classification fields so an edit doesn't drop them.
      if (postData[slug].region) md += 'region: "' + postData[slug].region.replace(/"/g, '\\"') + '"\n';
      if (postData[slug].cuisine) md += 'cuisine: "' + postData[slug].cuisine.replace(/"/g, '\\"') + '"\n';
      if (postData[slug].city) md += 'city: "' + postData[slug].city.replace(/"/g, '\\"') + '"\n';
      if (postData[slug].featured_image) md += 'featured_image: "' + postData[slug].featured_image.replace(/"/g, '\\"') + '"\n';
    }
    md += '---\n\n' + review + '\n';

    var path = 'content/' + section + '/' + slug + '.md';
    var res = await fetch(WORKER + '/contents/' + path);
    if (!res.ok) throw new Error('Failed to fetch file: ' + res.status);
    var fileData = await res.json();

    var updateRes = await fetch(WORKER + '/contents/' + path, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'Update ' + title,
        content: btoa(unescape(encodeURIComponent(md))),
        sha: fileData.sha
      })
    });
    if (!updateRes.ok) throw new Error('Failed to save: ' + updateRes.status);

    alert('Saved! Site will rebuild in about a minute.');
    closeEdit();
  } catch (e) {
    alert('Error: ' + e.message);
  } finally {
    document.getElementById('edit-save-btn').disabled = false;
    document.getElementById('edit-save-btn').textContent = 'Save';
  }
}

// ---- Delete ----

async function deletePost() {
  if (!confirm('Delete this post permanently?')) return;

  var slug = document.getElementById('edit-slug').value;
  var section = postData[slug].section || 'posts';

  document.getElementById('edit-delete-btn').disabled = true;
  document.getElementById('edit-delete-btn').textContent = 'Deleting...';

  try {
    var path = 'content/' + section + '/' + slug + '.md';
    var res = await fetch(WORKER + '/contents/' + path);
    if (!res.ok) throw new Error('Failed to fetch file: ' + res.status);
    var fileData = await res.json();

    var delRes = await fetch(WORKER + '/contents/' + path, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'Delete ' + postData[slug].title,
        sha: fileData.sha
      })
    });
    if (!delRes.ok) throw new Error('Failed to delete: ' + delRes.status);

    alert('Deleted! Site will rebuild in about a minute.');
    closeEdit();
    location.reload();
  } catch (e) {
    alert('Error: ' + e.message);
  } finally {
    document.getElementById('edit-delete-btn').disabled = false;
    document.getElementById('edit-delete-btn').textContent = 'Delete';
  }
}

// ---- Wish List ----

async function addWish() {
  var name = document.getElementById('wish-name').value.trim();
  var area = document.getElementById('wish-area').value.trim();
  var note = document.getElementById('wish-note').value.trim();
  if (!name) { alert('Give it a name first.'); return; }

  var btn = document.querySelector('.wish-add-btn');
  btn.disabled = true;
  btn.textContent = 'Adding...';

  try {
    var path = 'data/wishlist.json';
    var res = await fetch(WORKER + '/contents/' + path);
    if (!res.ok) throw new Error('Failed to load wish list: ' + res.status);
    var fileData = await res.json();
    var data = JSON.parse(decodeURIComponent(escape(atob(fileData.content))));
    data.items = data.items || [];
    data.items.push({ id: Date.now(), name: name, area: area, note: note });

    var updateRes = await fetch(WORKER + '/contents/' + path, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'Add ' + name + ' to wish list',
        content: btoa(unescape(encodeURIComponent(JSON.stringify(data, null, 2)))),
        sha: fileData.sha
      })
    });
    if (!updateRes.ok) throw new Error('Failed to save: ' + updateRes.status);

    alert('Added! Site will rebuild in about a minute.');
    location.reload();
  } catch (e) {
    alert('Error: ' + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Add to wish list';
  }
}

async function removeWish(id) {
  if (!confirm('Remove this from your wish list?')) return;

  try {
    var path = 'data/wishlist.json';
    var res = await fetch(WORKER + '/contents/' + path);
    if (!res.ok) throw new Error('Failed to load wish list: ' + res.status);
    var fileData = await res.json();
    var data = JSON.parse(decodeURIComponent(escape(atob(fileData.content))));
    data.items = (data.items || []).filter(function(item) { return item.id !== id; });

    var updateRes = await fetch(WORKER + '/contents/' + path, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'Remove from wish list',
        content: btoa(unescape(encodeURIComponent(JSON.stringify(data, null, 2)))),
        sha: fileData.sha
      })
    });
    if (!updateRes.ok) throw new Error('Failed to save: ' + updateRes.status);

    alert('Removed! Site will rebuild in about a minute.');
    location.reload();
  } catch (e) {
    alert('Error: ' + e.message);
  }
}
