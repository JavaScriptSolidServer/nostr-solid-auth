/**
 * Nostr-Solid Auth - Popup UI
 */

// Load and display current state
async function loadState() {
  // Get stored data
  const { trustedOrigins, autoSign, nostrPubkey } = await chrome.storage.local.get([
    'trustedOrigins',
    'autoSign',
    'nostrPubkey'
  ]);

  // Display identity
  if (nostrPubkey) {
    document.getElementById('pubkey').textContent = nostrPubkey;
    // Display as did:nostr (64-char hex format)
    document.getElementById('did').textContent = `did:nostr:${nostrPubkey}`;
  } else {
    document.getElementById('pubkey').textContent = 'Not connected yet';
    document.getElementById('did').textContent = 'Connect to a Solid server to initialize';
  }

  // Set auto-sign toggle
  document.getElementById('autoSign').checked = autoSign !== false;

  // Display trusted sites
  displayTrustedSites(trustedOrigins || {});
}

/**
 * Display trusted sites list
 */
function displayTrustedSites(trustedOrigins) {
  const listEl = document.getElementById('trustedList');
  const origins = Object.keys(trustedOrigins);

  if (origins.length === 0) {
    listEl.innerHTML = '<div class="empty-state">No trusted sites yet</div>';
    return;
  }

  listEl.innerHTML = origins
    .sort()
    .map(origin => {
      const data = trustedOrigins[origin];
      const added = new Date(data.addedAt).toLocaleDateString();

      return `
        <div class="trusted-item">
          <div class="trusted-origin" title="Added: ${added}">${origin}</div>
          <button class="btn-remove" data-origin="${origin}">Remove</button>
        </div>
      `;
    })
    .join('');

  // Add remove button handlers
  listEl.querySelectorAll('.btn-remove').forEach(btn => {
    btn.addEventListener('click', async () => {
      const origin = btn.dataset.origin;
      await removeTrustedSite(origin);
      await loadState(); // Reload
    });
  });
}

/**
 * Remove a trusted site
 */
async function removeTrustedSite(origin) {
  await chrome.runtime.sendMessage({
    type: 'TRUST_ORIGIN',
    origin: origin,
    trusted: false
  });
}

/**
 * Handle auto-sign toggle
 */
document.getElementById('autoSign').addEventListener('change', async (e) => {
  await chrome.storage.local.set({ autoSign: e.target.checked });
});

// Initialize
loadState();

// Reload on storage changes
chrome.storage.onChanged.addListener(() => {
  loadState();
});
