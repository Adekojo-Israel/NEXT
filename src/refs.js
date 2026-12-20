/* NEXT v16.1.0 — generic 8-character references (window.NEXTRefs).
   Requirements implemented here:
   - exactly 8 characters, human-readable (Crockford-style base32 alphabet with
     ambiguous characters I, L, O, 0, 1 removed);
   - generic — no database IDs, no personal information, no sector prefix needed;
   - cryptographically secure random (crypto.getRandomValues with rejection sampling:
     bytes >= 248 are redrawn, so % 31 over the 31-symbol alphabet is exactly uniform);
   - collision-safe: generate(exists) retries against the caller's existing set;
   - legacy references (NX-20261214-AB12, NX-001, CV-…, PJ-…, IN-…, PH-…) remain
     valid and resolvable so old links never break;
   - a reference is an identifier only — NEVER an authorisation mechanism. */
window.NEXTRefs = (() => {
  const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 31 symbols (I/L/O and 0/1 removed)
  const NEW_RE = /^[A-HJ-NP-Z2-9]{8}$/;
  const LEGACY_RE = /^(NX|CV|PJ|IN|PH|SR|TP)-[0-9A-Z-]{2,40}$/i;

  function random8() {
    // ALPHABET has 31 symbols (letters minus I/L/O, digits 2-9). Rejection sampling:
    // bytes >= 248 (31*8) are redrawn so ALPHABET[b % 31] is exactly uniform (no modulo bias).
    const bytes = new Uint8Array(8);
    for (let i = 0; i < bytes.length; i++) {
      let b;
      do { crypto.getRandomValues(new Uint8Array(1)); b = crypto.getRandomValues(new Uint8Array(1))[0]; } while (b >= 248);
      bytes[i] = b;
    }
    let out = '';
    for (let i = 0; i < bytes.length; i++) out += ALPHABET[bytes[i] % 31];
    return out;
  }

  // generate(exists) — exists(ref) must return true when the ref is taken.
  function generate(exists, maxTries) {
    const tries = maxTries || 12;
    for (let i = 0; i < tries; i++) {
      const ref = random8();
      if (!exists || !exists(ref)) return ref;
    }
    throw new Error('Could not generate a unique reference — please try again.');
  }

  const normalize = input => String(input == null ? '' : input).trim().toUpperCase().replace(/\s+/g, '');
  const isNewRef = ref => NEW_RE.test(normalize(ref));
  const isLegacyRef = ref => LEGACY_RE.test(String(ref == null ? '' : ref).trim());
  // Accepts the new 8-character format AND every legacy prefixed format.
  const isValid = ref => isNewRef(ref) || isLegacyRef(ref);

  // resolve(input, collections) — find a record by reference across one or more
  // arrays of records. Matches ref / reference / reference_code / id / code,
  // case-insensitively, new and legacy formats alike.
  function resolve(input, collections) {
    const want = normalize(input);
    if (!want || !isValid(want)) return null;
    for (const col of collections || []) {
      if (!Array.isArray(col)) continue;
      for (const rec of col) {
        if (!rec || typeof rec !== 'object') continue;
        const cands = [rec.ref, rec.reference, rec.reference_code, rec.id, rec.code];
        for (const c of cands) { if (c != null && normalize(c) === want) return rec; }
      }
    }
    return null;
  }

  const example = () => random8();

  return { ALPHABET, NEW_RE, LEGACY_RE, random8, generate, normalize, isNewRef, isLegacyRef, isValid, resolve, example };
})();
