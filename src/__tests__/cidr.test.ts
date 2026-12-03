/**
 * Tests for src/utils/cidr.ts — validation shared by the form and the page.
 */
import { describe, expect, it } from 'vitest';
import { isValidCidr, parseCidrPrefix } from '../utils/cidr';

describe('parseCidrPrefix', () => {
  it('accepts common IPv4 ranges', () => {
    expect(parseCidrPrefix('192.168.178.0/24')).toBe(24);
    expect(parseCidrPrefix('10.0.0.0/8')).toBe(8);
    expect(parseCidrPrefix('0.0.0.0/0')).toBe(0);
    expect(parseCidrPrefix(' 192.168.1.0/24 ')).toBe(24);
  });

  it('rejects empty and malformed input', () => {
    expect(parseCidrPrefix('')).toBeNull();
    expect(parseCidrPrefix('192.168.178.0')).toBeNull();
    expect(parseCidrPrefix('192.168.178/24')).toBeNull();
    expect(parseCidrPrefix('192.168.178.0/')).toBeNull();
    expect(parseCidrPrefix('192.168.178.0/33')).toBeNull();
    expect(parseCidrPrefix('abc')).toBeNull();
  });

  it('rejects octets above 255', () => {
    expect(parseCidrPrefix('192.168.300.0/24')).toBeNull();
    expect(parseCidrPrefix('256.0.0.0/24')).toBeNull();
  });
});

describe('isValidCidr', () => {
  it('matches parseCidrPrefix', () => {
    expect(isValidCidr('192.168.178.0/24')).toBe(true);
    expect(isValidCidr('192.168.178.0')).toBe(false);
    expect(isValidCidr('')).toBe(false);
  });
});
