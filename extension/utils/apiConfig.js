// API Configuration for Verity
// Google Fact Check Tools API (primary) + Claude AI fallback

const FACT_CHECK_ENDPOINT = 'https://factchecktools.googleapis.com/v1alpha1/claims:search';
const FACT_CHECK_MAX_RESULTS = 5;


/**
 * Load the Fact Check API key from extension settings (stored only in the browser).
 */
function getFactCheckApiKey() {
  return new Promise((resolve) => {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.sync) {
      resolve('');
      return;
    }

    chrome.storage.sync.get(
      {
        factCheckApiKey: ''
      },
      (items) => {
        resolve(items.factCheckApiKey || '');
      }
    );
  });
}

/**
 * Search for fact-checked claims using Google Fact Check API
 * (primary data source, considered "our API" in this extension).
 */
async function searchFactChecks(query) {
  const apiKey = await getFactCheckApiKey();

  if (!apiKey) {
    console.log('❌ Fact Check API key not configured. Set it in Verity Settings.');
    return null;
  }
  
  try {
    const url = `${FACT_CHECK_ENDPOINT}?query=${encodeURIComponent(query)}&key=${apiKey}&languageCode=en&maxResults=${FACT_CHECK_MAX_RESULTS}`;
    
    console.log('🔍 Searching fact checks for:', query);
    
    const response = await fetch(url);
    
    if (!response.ok) {
      console.error('API Error:', response.status, response.statusText);
      return null;
    }
    
    const data = await response.json();
    
    if (data.claims && data.claims.length > 0) {
      console.log('✅ Found', data.claims.length, 'fact checks');
      return data.claims;
    } else {
      console.log('ℹ️ No fact checks found for this claim');
      return [];
    }
    
  } catch (error) {
    console.error('❌ Fact Check API error:', error);
    return null;
  }
}

/**
 * Send a Claude request through the background service worker.
 * Resolves { result, error }: result is null when the key is missing or the call failed.
 */
function sendClaudeRequestToBackground(message) {
  return new Promise((resolve) => {
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) {
      resolve({ result: null, error: 'Extension runtime unavailable.' });
      return;
    }

    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        resolve({ result: null, error: chrome.runtime.lastError.message });
        return;
      }
      if (!response || !response.ok) {
        resolve({ result: null, error: response?.error || 'No response from background worker.' });
        return;
      }
      resolve({ result: response.result || null, error: null });
    });
  });
}

/**
 * Ask Claude to estimate how likely a claim is to be true.
 * Returns { result, error } where result is compatible with the verification modal.
 */
async function verifyClaimWithClaude(claimText) {
  const response = await sendClaudeRequestToBackground({ action: 'verifyClaimWithClaude', claimText });
  if (response.error) {
    console.error('❌ Claude AI verification error:', response.error);
  } else if (!response.result) {
    console.log('ℹ️ Claude API key not configured. Skipping AI fallback.');
  }
  return response;
}

/**
 * Verify a specific claim:
 * 1) Try Google Fact Check API (our structured fact-check database)
 * 2) If nothing is found, fall back to Claude AI to estimate probability
 */
async function verifyClaim(claimText) {
  // 1) Structured fact-checks (database/API)
  const factChecks = await searchFactChecks(claimText);
  
  if (Array.isArray(factChecks) && factChecks.length > 0) {
    // Get the most relevant fact check
    const topResult = factChecks[0];
    const claimReview = topResult.claimReview[0];
    
    // Determine rating
    let rating = 'questionable';
    let color = 'yellow';
    let confidence = 50;
    
    const ratingText = (claimReview.textualRating || '').toLowerCase();
    
    // Check for true/verified
    if (ratingText.includes('true') || 
        ratingText.includes('correct') || 
        ratingText.includes('accurate') ||
        ratingText.includes('mostly true')) {
      rating = 'verified';
      color = 'green';
      confidence = 85;
    } 
    // Check for false
    else if (ratingText.includes('false') || 
             ratingText.includes('incorrect') || 
             ratingText.includes('debunked') ||
             ratingText.includes('pants on fire')) {
      rating = 'false';
      color = 'red';
      confidence = 90;
    } 
    // Questionable/Mixed
    else if (ratingText.includes('misleading') || 
             ratingText.includes('partly') ||
             ratingText.includes('mixed') ||
             ratingText.includes('unproven')) {
      rating = 'questionable';
      color = 'yellow';
      confidence = 70;
    }
    
    return {
      verified: true,
      rating,
      color,
      confidence,
      reason: claimReview.textualRating,
      claim: topResult.text,
      claimant: topResult.claimant || 'Unknown',
      sources: [{
        name: claimReview.publisher.name,
        url: claimReview.url,
        title: claimReview.title
      }],
      reviewDate: claimReview.reviewDate
    };
  }

  // 2) AI fallback (Claude) if API has no info
  const { result: aiResult, error: aiError } = await verifyClaimWithClaude(claimText);
  if (aiResult) {
    return aiResult;
  }

  // 3) Final fallback: unknown
  return {
    verified: false,
    rating: 'unknown',
    reason: aiError
      ? `No fact-checks found and AI fallback failed: ${aiError}`
      : 'No fact-checks found and AI fallback unavailable (no Claude API key set).',
    aiError: aiError || null,
    confidence: 0,
    sources: [],
    claim: claimText
  };
}

console.log('✅ Verity API Config loaded - Fact Check API + Claude AI fallback (keys stored in settings)');