// Validate user-configured network endpoints before any credentials or email data
// are sent. Plain HTTP is allowed only for loopback development services.
function validateSecureUrl(value, label = "URL") {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${label} must be a valid HTTPS URL.`);
  }

  const localHost = parsed.hostname === "localhost"
    || parsed.hostname === "127.0.0.1"
    || parsed.hostname === "[::1]"
    || parsed.hostname === "::1";
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && localHost)) {
    throw new Error(`${label} must use HTTPS. HTTP is allowed only for localhost.`);
  }
  return parsed;
}
