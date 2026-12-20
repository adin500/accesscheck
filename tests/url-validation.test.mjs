
import test from "node:test";
import assert from "node:assert/strict";

import {
  isPrivateAddress,
  validateUrl
} from "../url-validation.mjs";

// IPv4 security tests
test("blocks private IPv4 addresses", () => {
  const blocked = [
    "10.0.0.1",
    "127.0.0.1",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1"
  ];

  for (const ip of blocked) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
});

test("allows public IPv4 addresses", () => {
  const allowed = [
    "8.8.8.8",
    "1.1.1.1",
    "93.184.216.34"
  ];

  for (const ip of allowed) {
    assert.equal(isPrivateAddress(ip), false, ip);
  }
});

// IPv6 security tests
test("blocks private and special IPv6 addresses", () => {
  const blocked = [
    "::1",
    "::",
    "fc00::1",
    "fd00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "2001:db8::1"
  ];

  for (const ip of blocked) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
});

test("allows a public IPv6 address", () => {
  assert.equal(
    isPrivateAddress("2606:4700:4700::1111"),
    false
  );
});

// URL validation tests
test("rejects invalid URLs", async () => {
  await assert.rejects(
    validateUrl("not-a-url"),
    /valid website URL/
  );
});

test("rejects unsupported protocols", async () => {
  await assert.rejects(
    validateUrl("file:///etc/passwd"),
    /Only HTTP and HTTPS/
  );
});

test("rejects URLs containing credentials", async () => {
  await assert.rejects(
    validateUrl("https://user:password@example.com"),
    /credentials/
  );
});

test("rejects localhost", async () => {
  await assert.rejects(
    validateUrl("http://localhost"),
    /Private websites/
  );
});

test("rejects local domain suffixes", async () => {
  const blocked = [
    "http://printer.local",
    "http://server.internal",
    "http://website.test",
    "http://example.invalid"
  ];

  for (const url of blocked) {
    await assert.rejects(
      validateUrl(url),
      /Private websites/
    );
  }
});

test("rejects private IPv4 targets", async () => {
  const blocked = [
    "http://127.0.0.1",
    "http://10.0.0.1",
    "http://192.168.1.1",
    "http://169.254.169.254"
  ];

  for (const url of blocked) {
    await assert.rejects(
      validateUrl(url),
      /Private IP addresses/
    );
  }
});

test("accepts a public IP address", async () => {
  const result = await validateUrl("https://8.8.8.8");

  assert.equal(result.protocol, "https:");
  assert.equal(result.hostname, "8.8.8.8");
});

test("removes URL fragments", async () => {
  const result = await validateUrl("https://8.8.8.8/page#section");

  assert.equal(result.hash, "");
  assert.equal(result.pathname, "/page");
});
