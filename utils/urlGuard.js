const dns = require("dns").promises;
const net = require("net");

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata"
]);

function createGuardError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function isPrivateIpv4(ip) {
  const parts = ip.split(".").map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }

  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true; // 224.0.0.0/4 multicast & 240.0.0.0/4 reserved
  return false;
}

function isPrivateOrReservedIp(rawIp) {
  if (!rawIp || typeof rawIp !== "string") return true;
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, "");
  const version = net.isIP(ip);

  if (version === 4) {
    return isPrivateIpv4(ip);
  }

  if (version === 6) {
    if (ip === "::1" || ip === "::" || ip === "0:0:0:0:0:0:0:1" || ip === "0:0:0:0:0:0:0:0") {
      return true;
    }

    // IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
    if (ip.startsWith("::ffff:")) {
      const mapped = ip.slice(7);
      if (net.isIP(mapped) === 4) {
        return isPrivateIpv4(mapped);
      }
      const hexMatch = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
      if (hexMatch) {
        const hi = parseInt(hexMatch[1], 16);
        const lo = parseInt(hexMatch[2], 16);
        const v4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
        return isPrivateIpv4(v4);
      }
      return true;
    }

    const firstSegment = ip.split(":")[0] || "";
    const firstWord = parseInt(firstSegment, 16);
    if (!Number.isNaN(firstWord)) {
      if ((firstWord & 0xfe00) === 0xfc00) return true; // fc00::/7 Unique Local
      if ((firstWord & 0xffc0) === 0xfe80) return true; // fe80::/10 Link-Local
      if ((firstWord & 0xff00) === 0xff00) return true; // ff00::/8 Multicast
    }

    return false;
  }

  return true;
}

async function assertSafeExternalUrl(rawUrl, { skipDnsLookup = false } = {}) {
  if (!rawUrl || typeof rawUrl !== "string") {
    throw createGuardError("URL tidak valid.");
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch (err) {
    throw createGuardError("Format URL tidak valid.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw createGuardError("URL hanya boleh menggunakan protokol http atau https.");
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname) {
    throw createGuardError("Hostname URL tidak valid.");
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".localdomain")
  ) {
    throw createGuardError("URL mengarah ke host internal yang tidak diizinkan.");
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw createGuardError("URL mengarah ke alamat IP privat atau internal yang diblokir.");
    }
    return parsed.toString();
  }

  if (!skipDnsLookup) {
    let records;
    try {
      records = await dns.lookup(hostname, { all: true });
    } catch (err) {
      throw createGuardError("Domain pada URL tidak dapat diresolusi.");
    }

    if (!Array.isArray(records) || records.length === 0) {
      throw createGuardError("Domain pada URL tidak memiliki alamat IP yang valid.");
    }

    for (const record of records) {
      if (isPrivateOrReservedIp(record.address)) {
        throw createGuardError("Domain URL mengarah ke alamat IP internal yang diblokir.");
      }
    }
  }

  return parsed.toString();
}

module.exports = {
  isPrivateOrReservedIp,
  assertSafeExternalUrl
};
