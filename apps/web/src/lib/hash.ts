// Hex digests for keys, salted hashes and signatures (Web Crypto, so it runs in the worker and in tests).

export const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

/** SHA-256 of the text, as 64 hex characters. */
export const sha256 = async (text: string) =>
  hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
