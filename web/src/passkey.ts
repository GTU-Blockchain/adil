// Passkey confirmation before a payment (fingerprint, face or screen lock). Report, stage B.
// The passkey only gates the payment on this phone: the household secret is random, not derived from it.
// shortcut: checked locally, not by the relayer or contract; it stops someone who picks up an unlocked
// phone, not someone with access to the browser's storage.
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n))
const toB64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b)))
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

export async function passkeySupported(): Promise<boolean> {
  // Browsers refuse passkeys on a bare IP address (the laptop's IP in the demo).
  if (/^[\d.]+$|:/.test(location.hostname)) return false
  return (
    window.isSecureContext &&
    typeof PublicKeyCredential !== 'undefined' &&
    (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false))
  )
}

/** Creates a passkey on this phone and returns its credential id. */
export async function createPasskey(): Promise<string> {
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: random(32),
      rp: { name: 'Evenhand' },
      user: { id: random(16), name: 'Evenhand household', displayName: 'Evenhand household' },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 }, // ES256
        { type: 'public-key', alg: -257 }, // RS256
      ],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null
  if (!cred) throw new Error('Passkey was not created.')
  return toB64(cred.rawId)
}

/** Asks the phone to verify the user with the saved passkey. Throws if cancelled or not verified. */
export async function confirmWithPasskey(credentialId: string): Promise<void> {
  const cred = (await navigator.credentials.get({
    publicKey: {
      challenge: random(32),
      allowCredentials: [{ type: 'public-key', id: fromB64(credentialId) }],
      userVerification: 'required',
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null
  const flags = cred ? new Uint8Array((cred.response as AuthenticatorAssertionResponse).authenticatorData)[32]! : 0
  if (!(flags & 0x04)) throw new Error('Payment not confirmed.') // UV flag: the user was verified
}
