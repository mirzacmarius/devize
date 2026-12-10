// Plain code, no schema library: the app checks a username with this before
// sending it, and a page shouldn't carry a validation library for one field.
const USERNAME = /^[a-z0-9]{3,32}$/;

/**
 * 3–32 letters or digits, stored in lower case; spaces around it are ignored.
 * Returns the username to store, or undefined when the value isn't one.
 */
export function username(value: string): string | undefined {
  const name = value.trim().toLowerCase();
  return USERNAME.test(name) ? name : undefined;
}
