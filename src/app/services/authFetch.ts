import { auth } from '../firebase/firebaseClient';

export async function getAuthIdToken(): Promise<string | null> {
  try {
    await auth.authStateReady();
  } catch {
    // ignore authStateReady errors
  }
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken();
  } catch {
    return null;
  }
}

export async function authorizedFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const token = await getAuthIdToken();
  if (!token) {
    throw new Error('Pro tuto akci je nutné se nejprve přihlásit povoleným účtem Google.');
  }

  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && typeof init.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('Authorization', `Bearer ${token}`);

  return fetch(input, {
    ...init,
    headers,
  });
}
