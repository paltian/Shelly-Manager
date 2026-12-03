/** Matches dotted-quad CIDR, e.g. 192.168.178.0/24. */
const CIDR_PATTERN = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/;

/**
 * Prefix length of a CIDR string, or null when it is not a valid IPv4 CIDR.
 * Shared by the discovery form (inline validation) and the page (run guard), so
 * the button state and the field error cannot disagree.
 */
export function parseCidrPrefix(cidr: string): number | null {
  const match = CIDR_PATTERN.exec(cidr.trim());
  if (!match) return null;

  for (let i = 1; i <= 4; i += 1) {
    const octet = Number(match[i]);
    if (octet > 255) return null;
  }

  const prefix = Number(match[5]);
  return prefix <= 32 ? prefix : null;
}

export function isValidCidr(cidr: string): boolean {
  return parseCidrPrefix(cidr) !== null;
}
