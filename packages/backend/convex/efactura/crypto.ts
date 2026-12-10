import { clientFor, type Environment } from "./config";

// ANAF's tokens let whoever holds them read a firm's invoices in SPV and send
// invoices in its name, so the database keeps them encrypted, with AES-GCM
// under a key drawn (HKDF) from the application's secret. A copy of the
// database alone, such as an export, gives nothing away; a new secret makes
// the old tokens unreadable, and their firms connect again, as ANAF asks
// anyway for tokens of another application.

const VERSION = "v1";
const encoder = new TextEncoder();

async function keyFor(environment: Environment): Promise<CryptoKey> {
  const client = clientFor(environment);
  if (!client) {
    throw new Error(`No ANAF application for ${environment}.`);
  }
  const base = await crypto.subtle.importKey(
    "raw",
    encoder.encode(client.clientSecret),
    "HKDF",
    false,
    ["deriveKey"],
  );
  return await crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: encoder.encode("devize/efactura"),
      info: encoder.encode(`tokens ${VERSION} ${environment}`),
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

function toBase64(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) {
    text += String.fromCharCode(byte);
  }
  return btoa(text);
}

function fromBase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}

/** A token as the database keeps it: "v1." and the IV and ciphertext in base64. */
export async function seal(
  token: string,
  environment: Environment,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      await keyFor(environment),
      encoder.encode(token),
    ),
  );
  const joined = new Uint8Array(iv.length + sealed.length);
  joined.set(iv);
  joined.set(sealed, iv.length);
  return `${VERSION}.${toBase64(joined)}`;
}

/** The token back, or null when the key changed or the text isn't one of ours. */
export async function unseal(
  sealed: string,
  environment: Environment,
): Promise<string | null> {
  const [version, body] = sealed.split(".");
  if (version !== VERSION || !body) {
    return null;
  }
  try {
    const bytes = fromBase64(body);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes.slice(0, 12) },
      await keyFor(environment),
      bytes.slice(12),
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}
