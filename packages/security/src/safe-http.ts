import * as dns from "node:dns/promises";
import * as http from "node:http";
import * as https from "node:https";
import * as net from "node:net";

const DEFAULT_MAX_RESPONSE_BYTES = 1024 * 1024;

export interface ResolvedSafeHttpTarget {
  url: URL;
  hostname: string;
  address: string;
  family: number;
}

function ipv4Octets(address: string): number[] | null {
  const octets = address.split(".").map(Number);
  return octets.length === 4 && octets.every((octet) => octet >= 0 && octet <= 255)
    ? octets
    : null;
}

function isRestrictedIpv4(address: string): boolean {
  const octets = ipv4Octets(address);
  if (!octets) return true;
  const [a, b, c] = octets;
  if (a === undefined || b === undefined || c === undefined) return true;

  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

function ipv4FromMappedIpv6(address: string): string | null {
  const normalized = address.toLowerCase();
  if (!normalized.startsWith("::ffff:")) return null;

  const suffix = normalized.slice(7);
  if (net.isIPv4(suffix)) return suffix;

  const groups = suffix.split(":");
  if (groups.length !== 2 || groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) {
    return null;
  }

  const g0 = groups[0];
  const g1 = groups[1];
  if (!g0 || !g1) return null;
  const high = Number.parseInt(g0, 16);
  const low = Number.parseInt(g1, 16);
  return [high >> 8, high & 255, low >> 8, low & 255].join(".");
}

function isRestrictedAddress(address: string): boolean {
  const version = net.isIP(address);
  if (version === 4) return isRestrictedIpv4(address);
  if (version !== 6) return true;

  const mappedIpv4 = ipv4FromMappedIpv6(address);
  if (mappedIpv4) return isRestrictedIpv4(mappedIpv4);

  const firstGroup = Number.parseInt(address.split(":")[0] || "0", 16);
  const inGlobalUnicastRange = (firstGroup & 0xe000) === 0x2000;
  const normalized = address.toLowerCase();
  return (
    !inGlobalUnicastRange ||
    normalized.startsWith("2001:db8:") ||
    normalized.startsWith("2001:0:") ||
    normalized.startsWith("2002:")
  );
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "loopback",
  "metadata",
  "metadata.google",
  "metadata.google.internal",
  "instance-data",
]);

function getHostname(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, "").toLowerCase().trim();
}

export async function resolveSafeHttpTarget(
  targetUrl: string | URL,
): Promise<ResolvedSafeHttpTarget> {
  let url: URL;
  try {
    url = targetUrl instanceof URL ? new URL(targetUrl.toString()) : new URL(targetUrl);
  } catch {
    throw new Error("The target URL is invalid.");
  }

  if (!new Set(["http:", "https:"]).has(url.protocol)) {
    throw new Error("Only HTTP and HTTPS target URLs are allowed.");
  }
  if (url.username || url.password) {
    throw new Error("Target URLs cannot contain embedded credentials.");
  }

  const hostname = getHostname(url);
  if (
    !hostname ||
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw new Error("The target URL resolves to a restricted host.");
  }

  const literalFamily = net.isIP(hostname);
  if (literalFamily) {
    if (isRestrictedAddress(hostname)) {
      throw new Error("The target URL resolves to a private or reserved address.");
    }
    return { url, hostname, address: hostname, family: literalFamily };
  }

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new Error("The target host could not be resolved.");
  }

  if (!addresses.length || addresses.some(({ address }) => isRestrictedAddress(address))) {
    throw new Error("The target host resolves to a private or reserved address.");
  }

  const selected = addresses[0]!;
  return {
    url,
    hostname,
    address: selected.address,
    family: selected.family || net.isIP(selected.address),
  };
}

function createPinnedLookup(resolvedTarget: ResolvedSafeHttpTarget) {
  return (
    _hostname: string,
    options: { all?: boolean },
    callback: (
      err: NodeJS.ErrnoException | null,
      address: string | Array<{ address: string; family: number }>,
      family?: number,
    ) => void,
  ) => {
    if (options?.all) {
      callback(null, [{ address: resolvedTarget.address, family: resolvedTarget.family }]);
      return;
    }
    callback(null, resolvedTarget.address, resolvedTarget.family);
  };
}

export async function safeHttpRequest(
  targetUrl: string | URL,
  {
    method = "GET",
    headers = {},
    body = null,
    signal,
  }: {
    method?: string;
    headers?: Record<string, string>;
    body?: string | Buffer | null;
    signal?: AbortSignal;
  } = {},
  {
    resolvedTarget = null,
    maxResponseBytes = DEFAULT_MAX_RESPONSE_BYTES,
  }: {
    resolvedTarget?: ResolvedSafeHttpTarget | null;
    maxResponseBytes?: number;
  } = {},
): Promise<Response> {
  const target = targetUrl instanceof URL ? targetUrl : new URL(targetUrl);
  const pinnedTarget = resolvedTarget ?? (await resolveSafeHttpTarget(target));

  if (
    getHostname(target) !== pinnedTarget.hostname ||
    target.protocol !== pinnedTarget.url.protocol ||
    target.port !== pinnedTarget.url.port
  ) {
    throw new Error("The request URL does not match its validated host.");
  }

  const transport = target.protocol === "https:" ? https : http;
  const requestPath = `${target.pathname}${target.search}`;
  const requestOptions: https.RequestOptions = {
    protocol: target.protocol,
    hostname: pinnedTarget.hostname,
    port: target.port || undefined,
    method,
    path: requestPath,
    headers,
    signal,
    maxHeaderSize: 16 * 1024,
    ...(net.isIP(pinnedTarget.hostname)
      ? {}
      : {
          lookup: createPinnedLookup(pinnedTarget) as unknown as https.RequestOptions["lookup"],
          servername: pinnedTarget.hostname,
        }),
  };

  const responseBuffer = await new Promise<{
    statusCode: number;
    statusMessage: string;
    headers: http.IncomingHttpHeaders;
    body: Buffer;
  }>((resolve, reject) => {
    let settled = false;
    const finish = (
      error: Error | null,
      value?: {
        statusCode: number;
        statusMessage: string;
        headers: http.IncomingHttpHeaders;
        body: Buffer;
      },
    ) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve(value!);
    };

    const request = transport.request(requestOptions, (response: http.IncomingMessage) => {
      const declaredLength = Number(response.headers["content-length"] || 0);
      if (declaredLength > maxResponseBytes) {
        response.destroy();
        request.destroy();
        finish(new Error("The remote response exceeded the allowed size."));
        return;
      }

      const chunks: Buffer[] = [];
      let bytesRead = 0;
      response.on("data", (chunk: Buffer) => {
        bytesRead += chunk.length;
        if (bytesRead > maxResponseBytes) {
          response.destroy();
          request.destroy();
          finish(new Error("The remote response exceeded the allowed size."));
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () =>
        finish(null, {
          statusCode: response.statusCode ?? 502,
          statusMessage: response.statusMessage ?? "",
          headers: response.headers,
          body: Buffer.concat(chunks),
        }),
      );
      response.on("error", (error: Error) => finish(error));
    });

    request.on("error", (error: Error) => finish(error));
    if (body !== null && body !== undefined) request.write(body);
    request.end();
  });

  const headersForResponse = new Headers();
  for (const [name, value] of Object.entries(responseBuffer.headers)) {
    if (Array.isArray(value)) {
      for (const item of value) headersForResponse.append(name, item);
    } else if (value !== undefined) {
      headersForResponse.set(name, String(value));
    }
  }

  const noBodyStatus = new Set([204, 205, 304]);
  return new Response(
    noBodyStatus.has(responseBuffer.statusCode)
      ? null
      : new Uint8Array(responseBuffer.body),
    {
      status: responseBuffer.statusCode,
      statusText: responseBuffer.statusMessage,
      headers: headersForResponse,
    },
  );
}
