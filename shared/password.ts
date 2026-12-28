const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

export const sha256 = async (text: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
export const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)).buffer);

/** The slow part of password protection. It runs on the person's own device, so the password never leaves it. */
export async function passwordProof(username: string, password: string): Promise<string> {
  const bytes = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', bytes.encode(password), 'PBKDF2', false, ['deriveBits']);
  const salt = bytes.encode(`good-side:${username.trim().toLowerCase()}`);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600_000 }, key, 256));
}
