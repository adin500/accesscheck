
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

function ipv4ToNumber(ip) {
  return ip.split(".").reduce(
    (value, part) => (value * 256) + Number(part),
    0
  );
}

function inRange(ip, start, end) {
  const value = ipv4ToNumber(ip);
  return value >= ipv4ToNumber(start) &&
         value <= ipv4ToNumber(end);
}

export function isPrivateAddress(ip) {
  const version = isIP(ip);

  if (version === 4) {
    const blockedRanges = [
      ["0.0.0.0", "0.255.255.255"],
      ["10.0.0.0", "10.255.255.255"],
      ["100.64.0.0", "100.127.255.255"],
      ["127.0.0.0", "127.255.255.255"],
      ["169.254.0.0", "169.254.255.255"],
      ["172.16.0.0", "172.31.255.255"],
      ["192.0.0.0", "192.0.0.255"],
      ["192.0.2.0", "192.0.2.255"],
      ["192.88.99.0", "192.88.99.255"],
      ["192.168.0.0", "192.168.255.255"],
      ["198.18.0.0", "198.19.255.255"],
      ["198.51.100.0", "198.51.100.255"],
      ["203.0.113.0", "203.0.113.255"],
      ["224.0.0.0", "255.255.255.255"]
    ];

    return blockedRanges.some(([start, end]) =>
      inRange(ip, start, end)
    );
  }

  if (version === 6) {
    const value = ip.toLowerCase();

    // Reject IPv4-mapped IPv6 addresses.
    if (value.includes("." ) || value.startsWith("::ffff:")) {
      return true;
    }

    // Only allow globally routable IPv6 unicast space (2000::/3).
    const firstGroup = value.split(":").filter(Boolean)[0];

    if (!firstGroup) return true;

    const first = parseInt(firstGroup, 16);

    if (Number.isNaN(first) || first < 0x2000 || first > 0x3fff) {
      return true;
    }

    // Reject documentation and special-purpose ranges.
    if (
      value.startsWith("2001:db8:") ||
      value === "2001:db8" ||
      value.startsWith("2001:0:") ||
      value.startsWith("2001:2:")
    ) {
      return true;
    }

    return false;
  }

  // Unknown or invalid address: block it.
  return true;
}

export async function validateUrl(value) {
  let url;

  try {
    url = new URL(value);
  } catch {
    throw new Error("Please enter a valid website URL.");
  }

  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Only HTTP and HTTPS websites are allowed.");
  }

  if (url.username || url.password) {
    throw new Error("URLs containing credentials are not allowed.");
  }

  const hostname = url.hostname
    .replace(/^\[/, "")
    .replace(/\]$/, "")
    .toLowerCase();

  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".test") ||
    hostname.endsWith(".invalid")
  ) {
    throw new Error("Private websites cannot be scanned.");
  }

  const version = isIP(hostname);

  if (version) {
    if (isPrivateAddress(hostname)) {
      throw new Error("Private IP addresses cannot be scanned.");
    }
  } else {
    if (!hostname.includes(".") || hostname.endsWith(".")) {
      throw new Error("Invalid website hostname.");
    }

    let addresses;

    try {
      addresses = await lookup(hostname, { all: true, verbatim: true });
    } catch {
      throw new Error("Unable to resolve website hostname.");
    }

    if (
      !addresses.length ||
      addresses.some(entry => isPrivateAddress(entry.address))
    ) {
      throw new Error(
        "Website resolves to a restricted IP address."
      );
    }
  }

  url.hash = "";

  return url;
}
