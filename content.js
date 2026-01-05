/**
 * Nostr-Solid Auth - Content Script
 * Bridges to NIP-07 window.nostr API and generates auth headers
 */

// Listen for auth required messages from background script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'AUTH_REQUIRED') {
    handleAuthRequired(message);
  }
});

/**
 * Handle 401 authentication requirement
 */
async function handleAuthRequired({ url, origin, isTrusted, autoSign, method }) {
  console.log('[Nostr-Solid Auth] Auth required for:', url);

  // Check if nos2x/Alby/etc is available
  if (!window.nostr) {
    console.warn('[Nostr-Solid Auth] No NIP-07 provider found (nos2x, Alby, etc.)');
    showNotification('Nostr wallet extension required', 'error');
    return;
  }

  // If not trusted, show trust prompt
  if (!isTrusted) {
    const shouldTrust = await showTrustPrompt(origin);
    if (!shouldTrust) {
      console.log('[Nostr-Solid Auth] User declined to trust origin');
      return;
    }

    // Save trust decision
    await chrome.runtime.sendMessage({
      type: 'TRUST_ORIGIN',
      origin: origin,
      trusted: true
    });
  }

  // Generate and sign auth event
  try {
    const authHeader = await generateAuthHeader(url, method);

    if (authHeader) {
      // Store pubkey for did:nostr identity
      const pubkey = await window.nostr.getPublicKey();
      if (isValidNostrPubkey(pubkey)) {
        await chrome.runtime.sendMessage({
          type: 'SET_PUBKEY',
          pubkey: pubkey
        });
      }

      // Retry the request with auth header
      console.log('[Nostr-Solid Auth] Retrying with Nostr auth');
      retryRequestWithAuth(url, method, authHeader);
    }
  } catch (error) {
    console.error('[Nostr-Solid Auth] Failed to generate auth:', error);
    showNotification('Authentication failed: ' + error.message, 'error');
  }
}

/**
 * Generate NIP-98 HTTP Auth header
 * @param {string} url - Full URL to authenticate to
 * @param {string} method - HTTP method (GET, POST, etc.)
 * @returns {Promise<string>} Authorization header value
 */
async function generateAuthHeader(url, method = 'GET') {
  if (!window.nostr) {
    throw new Error('No Nostr provider available');
  }

  // Get public key from provider
  const pubkey = await window.nostr.getPublicKey();

  // Validate pubkey is 64-char hex (did:nostr format)
  if (!isValidNostrPubkey(pubkey)) {
    throw new Error(`Invalid pubkey format: must be 64-char hex, got: ${pubkey}`);
  }

  // Create NIP-98 HTTP Auth event (kind 27235)
  const event = {
    kind: 27235,
    created_at: Math.floor(Date.now() / 1000),
    tags: [
      ['u', url],
      ['method', method.toUpperCase()]
    ],
    content: ''
  };

  // Sign with NIP-07 provider (nos2x, Alby, etc.)
  const signedEvent = await window.nostr.signEvent(event);

  // Verify signature format
  if (!signedEvent.sig || signedEvent.sig.length !== 128) {
    throw new Error('Invalid signature from Nostr provider');
  }

  // Encode as base64 for Authorization header
  const eventJson = JSON.stringify(signedEvent);
  const eventBase64 = btoa(eventJson);

  return `Nostr ${eventBase64}`;
}

/**
 * Validate Nostr pubkey format (64-char hex for did:nostr)
 */
function isValidNostrPubkey(pubkey) {
  if (typeof pubkey !== 'string') return false;
  if (pubkey.length !== 64) return false;
  return /^[0-9a-fA-F]{64}$/.test(pubkey);
}

/**
 * Show trust prompt to user
 */
async function showTrustPrompt(origin) {
  return new Promise((resolve) => {
    const shouldTrust = confirm(
      `Allow Nostr-Solid Auth to authenticate to:\n\n${origin}\n\n` +
      `This will use your Nostr key to sign requests.\n\n` +
      `Your key will be managed by your Nostr provider (nos2x, Alby, etc.)`
    );
    resolve(shouldTrust);
  });
}

/**
 * Retry request with Authorization header
 */
function retryRequestWithAuth(url, method, authHeader) {
  // For GET requests, we can just reload with the header
  // For other methods, the page will need to handle this

  if (method === 'GET') {
    // Reload page - the header will be added by declarativeNetRequest
    // (This is a simplified version - full implementation would use
    // declarativeNetRequest to modify headers before the request)
    console.log('[Nostr-Solid Auth] Would retry with header:', authHeader.substring(0, 50) + '...');

    // Store the auth header for the next request
    sessionStorage.setItem('nostr-auth-header', authHeader);
    sessionStorage.setItem('nostr-auth-url', url);

    // Reload to retry
    setTimeout(() => {
      window.location.reload();
    }, 100);
  } else {
    showNotification('Authentication ready - please retry your request', 'info');
  }
}

/**
 * Show notification to user
 */
function showNotification(message, type = 'info') {
  // Create notification element
  const notification = document.createElement('div');
  notification.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    background: ${type === 'error' ? '#fee' : '#efe'};
    border: 2px solid ${type === 'error' ? '#fcc' : '#cfc'};
    border-radius: 8px;
    padding: 16px;
    max-width: 300px;
    z-index: 999999;
    font-family: sans-serif;
    font-size: 14px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.15);
  `;
  notification.textContent = message;

  document.body.appendChild(notification);

  // Auto-remove after 5 seconds
  setTimeout(() => {
    notification.remove();
  }, 5000);
}

console.log('[Nostr-Solid Auth] Content script loaded');
