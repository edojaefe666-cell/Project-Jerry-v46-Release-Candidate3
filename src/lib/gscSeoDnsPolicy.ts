import { isIP } from 'node:net';
import { validateGscSeoCrawlTarget } from './gscSeoAuditEngine.ts';

export interface GscSeoDnsResolver {
  /** Must return the complete A and AAAA answer set, not only the first address. */
  resolveAll(hostname: string): Promise<readonly string[]>;
}

export interface GscSeoResolvedTarget {
  url: URL;
  hostname: string;
  addresses: readonly string[];
}

const IPV4_BLOCKED: readonly [number, number][] = [
  [0x00000000, 8], [0x0a000000, 8], [0x64400000, 10], [0x7f000000, 8],
  [0xa9fe0000, 16], [0xac100000, 12], [0xc0000000, 24], [0xc0000200, 24],
  [0xc0586300, 24], [0xc0a80000, 16], [0xc6120000, 15], [0xc6336400, 24],
  [0xcb007100, 24], [0xe0000000, 4], [0xf0000000, 4]
];

function ipv4Number(address: string): number {
  const parts = address.split('.').map(Number);
  return (((parts[0] * 256 + parts[1]) * 256 + parts[2]) * 256 + parts[3]) >>> 0;
}

function inIpv4Range(address: number, network: number, prefix: number): boolean {
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (address & mask) === (network & mask);
}

function ipv6Number(address: string): bigint {
  let value = address.toLowerCase();
  if (value.includes('.')) throw new Error('IPv4-embedded IPv6 addresses are not accepted.');
  const halves = value.split('::');
  if (halves.length > 2) throw new Error('Invalid IPv6 address.');
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const groups = halves.length === 2
    ? [...left, ...Array(8 - left.length - right.length).fill('0'), ...right]
    : left;
  if (groups.length !== 8 || groups.some(group => !/^[0-9a-f]{1,4}$/.test(group))) {
    throw new Error('Invalid IPv6 address.');
  }
  return groups.reduce((result, group) => (result << 16n) | BigInt(parseInt(group, 16)), 0n);
}

function inIpv6Range(address: bigint, network: bigint, prefix: number): boolean {
  const shift = BigInt(128 - prefix);
  return (address >> shift) === (network >> shift);
}

/** Conservative routability filter; uncertain/special-use ranges fail closed. */
export function isGscSeoPublicAddress(value: string): boolean {
  const version = isIP(value);
  if (version === 4) {
    const numeric = ipv4Number(value);
    return !IPV4_BLOCKED.some(([network, prefix]) => inIpv4Range(numeric, network, prefix));
  }
  if (version !== 6) return false;

  let numeric: bigint;
  try {
    numeric = ipv6Number(value);
  } catch {
    return false;
  }
  // Only global-unicast 2000::/3 is considered; exclude known special-use blocks.
  if (!inIpv6Range(numeric, 0x20000000000000000000000000000000n, 3)) return false;
  const blocked: readonly [bigint, number][] = [
    [0x20010000000000000000000000000000n, 32], // Teredo
    [0x20010002000000000000000000000000n, 48], // benchmarking
    [0x20010010000000000000000000000000n, 28], // ORCHID
    [0x20010db8000000000000000000000000n, 32], // documentation
    [0x20020000000000000000000000000000n, 16], // 6to4
    [0x20010000000000000000000000000000n, 23] // conservative special-purpose 2001::/23
  ];
  return !blocked.some(([network, prefix]) => inIpv6Range(numeric, network, prefix));
}

/**
 * Performs DNS preflight only. It does not open a socket and does not pin an address.
 * A future HTTP transport must connect to one of these exact validated addresses while
 * preserving the original hostname for TLS SNI/Host, and repeat this check per redirect.
 */
export async function resolveGscSeoPublicTarget(
  value: string,
  resolver: GscSeoDnsResolver,
  maxAddresses = 16
): Promise<GscSeoResolvedTarget> {
  if (!Number.isSafeInteger(maxAddresses) || maxAddresses < 1 || maxAddresses > 32) {
    throw new Error('DNS address limit must be an integer between 1 and 32.');
  }
  const url = validateGscSeoCrawlTarget(value);
  const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
  const answers = await resolver.resolveAll(hostname);
  if (!Array.isArray(answers) || answers.length === 0 || answers.length > maxAddresses) {
    throw new Error('DNS must return a non-empty, bounded complete address set.');
  }
  const unique = [...new Set(answers)];
  if (unique.length !== answers.length || unique.some(address => !isGscSeoPublicAddress(address))) {
    throw new Error('DNS returned duplicate, invalid or non-public addresses; crawl denied.');
  }
  return { url, hostname, addresses: unique };
}
