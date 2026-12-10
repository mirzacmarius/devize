/**
 * Whether someone is signed in, for the router: route guards run outside
 * React, so the app's AuthBridge (src/main.tsx) copies Convex Auth's state
 * here. Until Convex has answered, guards wait.
 */
type AuthState = { isLoading: boolean; isAuthenticated: boolean };

let state: AuthState = { isLoading: true, isAuthenticated: false };
let waiting: Array<() => void> = [];

export function setAuthState(next: AuthState) {
  state = next;
  if (!next.isLoading) {
    const resolve = waiting;
    waiting = [];
    for (const done of resolve) done();
  }
}

/** Resolves once Convex knows, with whether someone is signed in. */
export async function isSignedIn(): Promise<boolean> {
  if (state.isLoading) {
    await new Promise<void>((resolve) => waiting.push(resolve));
  }
  return state.isAuthenticated;
}
