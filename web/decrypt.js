"use strict";
// Version 1 mirrors seal() in compile_set.py. The public set name is authenticated.
async function decryptSet(entry, passphrase) {
  if (entry.v !== 1) throw new Error("Unsupported catalog version");
  const decode = value => Uint8Array.from(atob(value), ch => ch.charCodeAt(0));
  const utf8 = new TextEncoder();
  const material = await crypto.subtle.importKey("raw", utf8.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({
    name: "PBKDF2", hash: "SHA-256", salt: decode(entry.salt), iterations: 600000
  }, material, {name: "AES-GCM", length: 256}, false, ["decrypt"]);
  const bytes = await crypto.subtle.decrypt({
    name: "AES-GCM", iv: decode(entry.iv),
    additionalData: utf8.encode("ProblemLab/1\n" + entry.name)
  }, key, decode(entry.data));
  return JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(bytes));
}

if (typeof module !== "undefined" && module.exports) module.exports = decryptSet;
