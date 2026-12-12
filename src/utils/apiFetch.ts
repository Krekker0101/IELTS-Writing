import { auth } from '../lib/firebase';
import { detectCountryFromClient } from './pricing';

export async function getFreshIdToken(forceRefresh = false): Promise<string | null> {
  const currentUser = auth.currentUser;
  if (!currentUser) return null;
  try {
    return await currentUser.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

export async function authorizedFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const detectedCountry = detectCountryFromClient();
  const buildHeaders = (token: string | null): Headers => {
    const headers = new Headers(init.headers);
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    if (!headers.has('X-User-Country') && detectedCountry) {
      headers.set('X-User-Country', detectedCountry);
    }
    return headers;
  };

  const token = await getFreshIdToken(false);
  let res = await fetch(input, {
    ...init,
    headers: buildHeaders(token),
  });

  if (res.status === 401 && auth.currentUser) {
    const refreshed = await getFreshIdToken(true);
    if (refreshed && refreshed !== token) {
      res = await fetch(input, {
        ...init,
        headers: buildHeaders(refreshed),
      });
    }
  }

  return res;
}
