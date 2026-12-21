import https from 'node:https';
import type { IncomingHttpHeaders } from 'node:http';
import { isIP, type LookupFunction } from 'node:net';
import {
  isGscSeoPublicAddress
} from './gscSeoDnsPolicy.ts';
import type {
  GscSeoPinnedHttpsRequest,
  GscSeoPinnedHttpsResponse,
  GscSeoPinnedHttpsTransport
} from './gscSeoCrawler.ts';

/**
 * A DNS lookup callback that never resolves the hostname. It returns only the
 * literal address previously checked by the DNS policy. The HTTPS request still
 * uses the original hostname for SNI, Host and certificate verification.
 */
export function createGscSeoPinnedLookup(address: string): LookupFunction {
  const family = isIP(address);
  if ((family !== 4 && family !== 6) || !isGscSeoPublicAddress(address)) {
    throw new Error('Pinned HTTPS lookup requires a validated public IP address.');
  }

  return ((_hostname, options, callback) => {
    if (typeof options === 'object' && options !== null && options.all) {
      callback(null, [{ address, family }]);
      return;
    }
    callback(null, address, family);
  }) as LookupFunction;
}

function normalizeHeaders(
  headers: IncomingHttpHeaders
): Record<string, string | undefined> {
  const normalized: Record<string, string | undefined> = {};
  for (const [name, value] of Object.entries(headers)) {
    normalized[name.toLowerCase()] = Array.isArray(value) ? value.join(', ') : value;
  }
  return normalized;
}

export function validateGscSeoContentLength(value: string | undefined, maxBytes: number): void {
  if (value !== undefined && (!/^\\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) > maxBytes)) {
    throw new Error('Pinned HTTPS response declared an invalid or excessive Content-Length.');
  }
}

function validateRequest(request: GscSeoPinnedHttpsRequest): void {
  if (!request || request.port !== 443 ||
      !request.hostname || request.hostname !== request.servername ||
      request.hostname.includes(':') || isIP(request.hostname) !== 0 ||
      !/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(request.hostname) ||
      request.hostHeader !== request.hostname ||
      !request.path.startsWith('/') || /[\r\n#]/.test(request.path) ||
      !Number.isSafeInteger(request.timeoutMs) || request.timeoutMs < 1_000 || request.timeoutMs > 30_000 ||
      !Number.isSafeInteger(request.maxBytes) || request.maxBytes < 1 || request.maxBytes > 1_048_576 ||
      !isGscSeoPublicAddress(request.address)) {
    throw new Error('Pinned HTTPS request failed its local security checks.');
  }

  const allowedHeaders = new Set(['accept', 'accept-encoding', 'cache-control', 'connection', 'user-agent']);
  for (const [name, value] of Object.entries(request.headers)) {
    if (!allowedHeaders.has(name.toLowerCase()) || typeof value !== 'string' || /[\r\n]/.test(value)) {
      throw new Error('Pinned HTTPS request contains a disallowed header.');
    }
  }
  if (request.headers['Accept-Encoding']?.toLowerCase() !== 'identity') {
    throw new Error('Pinned HTTPS transport requires identity content encoding.');
  }
}

/**
 * Concrete Node HTTPS transport. It disables connection pooling and supplies a
 * lookup callback that can return only the validated IP. Redirects are not
 * followed here; the crawler coordinator revalidates every redirect itself.
 */
export function createGscSeoPinnedHttpsTransport(): GscSeoPinnedHttpsTransport {
  return {
    request(request): Promise<GscSeoPinnedHttpsResponse> {
      return new Promise((resolve, reject) => {
        try {
          validateRequest(request);
        } catch (error) {
          reject(error);
          return;
        }

        let settled = false;
        const fail = (error: Error) => {
          if (settled) return;
          settled = true;
          reject(error);
        };

        const req = https.request({
          protocol: 'https:',
          hostname: request.hostname,
          port: request.port,
          path: request.path,
          method: 'GET',
          headers: { ...request.headers, Host: request.hostHeader },
          servername: request.servername,
          rejectUnauthorized: true,
          agent: false,
          lookup: createGscSeoPinnedLookup(request.address),
          signal: request.signal
        }, response => {
          const headers = normalizeHeaders(response.headers);
          const declaredLength = headers['content-length'];
          if (declaredLength !== undefined &&
              (!/^\\d+$/.test(declaredLength) || Number(declaredLength) > request.maxBytes)) {
            response.destroy();
            fail(new Error('Pinned HTTPS response declared an invalid or excessive Content-Length.'));
            return;
          }
          const encoding = headers['content-encoding'];
          if (encoding && encoding.toLowerCase() !== 'identity') {
            response.destroy();
            fail(new Error('Pinned HTTPS transport rejects compressed response bodies.'));
            return;
          }

          const chunks: Buffer[] = [];
          let totalBytes = 0;
          response.on('data', (chunk: Buffer | Uint8Array | string) => {
            if (settled) return;
            const bytes = typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk);
            totalBytes += bytes.byteLength;
            if (totalBytes > request.maxBytes) {
              response.destroy();
              req.destroy(new Error('Pinned HTTPS response exceeded the configured byte limit.'));
              fail(new Error('Pinned HTTPS response exceeded the configured byte limit.'));
              return;
            }
            chunks.push(bytes);
          });
          response.on('end', () => {
            if (settled) return;
            settled = true;
            resolve({
              statusCode: response.statusCode ?? 0,
              headers,
              body: Buffer.concat(chunks, totalBytes)
            });
          });
          response.on('error', fail);
        });

        req.setTimeout(request.timeoutMs, () => {
          req.destroy(new Error('Pinned HTTPS request timed out.'));
        });
        req.on('error', fail);
        req.end();
      });
    }
  };
}
