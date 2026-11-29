import { decodeJwt } from 'jose';

// The gateway verified the token with Ki.CL-identity's JWKS before forwarding it, so it is only read here.
export function subject(token: string | undefined): string | null {
  if (!token) {
    return null;
  }

  try {
    return decodeJwt(token).sub ?? null;
  } catch {
    return null;
  }
}
