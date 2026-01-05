/**
 * Nostr-Solid Auth - Background Service Worker
 * Detects 401 responses and coordinates Nostr-based authentication
 */

// Storage keys
const STORAGE_KEYS = {
  TRUSTED_ORIGINS: 'trustedOrigins',
  AUTO_SIGN: 'autoSign',
  PUBKEY: 'nostrPubkey'
};

// Initialize extension
chrome.runtime.onInstalled.addListener(async () => {
  console.log('[Nostr-Solid Auth] Extension installed');

  // Initialize storage
  const defaults = {
    [STORAGE_KEYS.TRUSTED_ORIGINS]: {},
    [STORAGE_KEYS.AUTO_SIGN]: true
  };

  const existing = await chrome.storage.local.get(Object.keys(defaults));
  const toSet = {};

  for (const [key, value] of Object.entries(defaults)) {
    if (existing[key] === undefined) {
      toSet[key] = value;
    }
  }

  if (Object.keys(toSet).length > 0) {
    await chrome.storage.local.set(toSet);
  }
});

// Listen for 401 responses
chrome.webRequest.onCompleted.addListener(
  async (details) => {
    if (details.statusCode === 401) {
      console.log('[Nostr-Solid Auth] Detected 401 response:', details.url);

      // Check if this origin is trusted
      const origin = new URL(details.url).origin;
      const { trustedOrigins, autoSign } = await chrome.storage.local.get([
        STORAGE_KEYS.TRUSTED_ORIGINS,
        STORAGE_KEYS.AUTO_SIGN
      ]);

      const isTrusted = trustedOrigins[origin];

      // Send message to content script
      chrome.tabs.sendMessage(details.tabId, {
        type: 'AUTH_REQUIRED',
        url: details.url,
        origin: origin,
        isTrusted: isTrusted,
        autoSign: autoSign && isTrusted,
        method: details.method
      }).catch(err => {
        console.log('[Nostr-Solid Auth] Could not send message to tab:', err.message);
      });
    }
  },
  { urls: ['<all_urls>'] }
);

// Handle messages from content script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'TRUST_ORIGIN') {
    handleTrustOrigin(message.origin, message.trusted).then(sendResponse);
    return true; // Async response
  }

  if (message.type === 'GET_PUBKEY') {
    chrome.storage.local.get([STORAGE_KEYS.PUBKEY]).then(result => {
      sendResponse({ pubkey: result[STORAGE_KEYS.PUBKEY] });
    });
    return true;
  }

  if (message.type === 'SET_PUBKEY') {
    handleSetPubkey(message.pubkey).then(sendResponse);
    return true;
  }
});

/**
 * Trust or untrust an origin
 */
async function handleTrustOrigin(origin, trusted) {
  const { trustedOrigins } = await chrome.storage.local.get([STORAGE_KEYS.TRUSTED_ORIGINS]);

  if (trusted) {
    trustedOrigins[origin] = {
      addedAt: Date.now(),
      lastUsed: Date.now()
    };
  } else {
    delete trustedOrigins[origin];
  }

  await chrome.storage.local.set({ [STORAGE_KEYS.TRUSTED_ORIGINS]: trustedOrigins });

  console.log('[Nostr-Solid Auth] Origin trust updated:', origin, trusted);
  return { success: true };
}

/**
 * Validate and store Nostr pubkey (must be 64-char hex for did:nostr)
 */
async function handleSetPubkey(pubkey) {
  // Validate: must be 64-character hex string
  if (!isValidNostrPubkey(pubkey)) {
    return {
      success: false,
      error: 'Invalid Nostr pubkey: must be 64-character hex string (did:nostr format)'
    };
  }

  await chrome.storage.local.set({ [STORAGE_KEYS.PUBKEY]: pubkey });
  console.log('[Nostr-Solid Auth] Pubkey stored:', pubkey);

  return { success: true };
}

/**
 * Validate Nostr pubkey format (64-char hex for did:nostr)
 * @param {string} pubkey - The public key to validate
 * @returns {boolean} True if valid
 */
function isValidNostrPubkey(pubkey) {
  if (typeof pubkey !== 'string') return false;

  // Must be exactly 64 characters
  if (pubkey.length !== 64) return false;

  // Must be valid hex (0-9, a-f, A-F)
  return /^[0-9a-fA-F]{64}$/.test(pubkey);
}

// Export for testing
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { isValidNostrPubkey };
}
