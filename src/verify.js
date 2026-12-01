function hexToBytes(hex) {
  const clean = (hex || '').trim();
  if (clean.length % 2 !== 0) throw new Error('hex invalide');
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * Vérifie la signature Ed25519 envoyée par Discord
 * (en-têtes X-Signature-Ed25519 et X-Signature-Timestamp).
 */
export async function verifyDiscordRequest(body, signatureHex, timestamp, publicKeyHex) {
  if (!signatureHex || !timestamp || !publicKeyHex) return false;
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      hexToBytes(publicKeyHex),
      'Ed25519',
      false,
      ['verify']
    );
    return await crypto.subtle.verify(
      'Ed25519',
      key,
      hexToBytes(signatureHex),
      new TextEncoder().encode(timestamp + body)
    );
  } catch {
    return false;
  }
}
