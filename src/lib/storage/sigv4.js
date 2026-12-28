// AWS Signature Version 4 for S3-compatible object storage (Cloudflare R2, S3, MinIO).
// Pure WebCrypto: no credentials are read here, nothing is stored, and the module is
// testable outside the app runtime.
//
// Two entry points:
//   presignUrl  -> a short-lived URL the browser or the Windows worker uses directly
//   signedFetch -> a signed control-plane request made from the server (multipart create,
//                  complete, abort, HEAD, DELETE)

const encoder = new TextEncoder();

export function encodeRfc3986(value) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
}

export function toHex(bytes) {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function sha256Hex(payload) {
  const data = typeof payload === "string" ? encoder.encode(payload) : payload;
  const digest = await crypto.subtle.digest("SHA-256", data);
  return toHex(new Uint8Array(digest));
}

async function hmac(key, message) {
  const cryptoKey = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(message));
  return new Uint8Array(signature);
}

async function signingKey(secret, dateStamp, region, service = "s3") {
  let key = await hmac(encoder.encode(`AWS4${secret}`), dateStamp);
  key = await hmac(key, region);
  key = await hmac(key, service);
  return hmac(key, "aws4_request");
}

export function amzDates(now = new Date()) {
  const amzDate = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return { amzDate, dateStamp: amzDate.slice(0, 8) };
}

// Path-style (R2, MinIO) or virtual-host style (classic S3).
export function objectHost(config) {
  const host = new URL(config.endpoint).host;
  return config.forcePathStyle === false ? `${config.bucket}.${host}` : host;
}

export function canonicalPath(config, key) {
  const segments = [];
  if (config.forcePathStyle !== false) segments.push(config.bucket);
  for (const part of String(key ?? "").split("/")) {
    if (part !== "") segments.push(encodeRfc3986(part));
  }
  return `/${segments.join("/")}`;
}

// Empty values are kept ("?uploads" signs as "uploads="); null and undefined are dropped.
export function canonicalQuery(params = {}) {
  return Object.keys(params)
    .filter((name) => params[name] !== undefined && params[name] !== null)
    .map((name) => [encodeRfc3986(name), encodeRfc3986(String(params[name]))])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, value]) => `${name}=${value}`)
    .join("&");
}

function credentialScope(dateStamp, region) {
  return `${dateStamp}/${region}/s3/aws4_request`;
}

export async function presignUrl({ config, method = "GET", key = "", expiresIn = 3600, query = {}, now = new Date() }) {
  const { amzDate, dateStamp } = amzDates(now);
  const scope = credentialScope(dateStamp, config.region);
  const host = objectHost(config);
  const params = {
    ...query,
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${config.accessKeyId}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(expiresIn),
    "X-Amz-SignedHeaders": "host",
  };
  const path = canonicalPath(config, key);
  const canonicalRequest = [method, path, canonicalQuery(params), `host:${host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, await sha256Hex(canonicalRequest)].join("\n");
  const signature = toHex(await hmac(await signingKey(config.secretAccessKey, dateStamp, config.region), stringToSign));
  const url = `${config.endpoint}${path}?${canonicalQuery(params)}&X-Amz-Signature=${signature}`;
  return { url, expiresAt: new Date(now.getTime() + expiresIn * 1000).toISOString(), expiresIn };
}

export async function signedFetch({ config, method = "GET", key = "", query = {}, body = "", headers = {}, now = new Date() }) {
  const { amzDate, dateStamp } = amzDates(now);
  const scope = credentialScope(dateStamp, config.region);
  const host = objectHost(config);
  const payloadHash = await sha256Hex(body);

  const signable = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
    ...Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value])),
  };
  const names = Object.keys(signable).sort();
  const canonicalHeaders = names.map((name) => `${name}:${String(signable[name]).trim()}\n`).join("");
  const signedHeaders = names.join(";");
  const path = canonicalPath(config, key);
  const queryString = canonicalQuery(query);
  const canonicalRequest = [method, path, queryString, canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, await sha256Hex(canonicalRequest)].join("\n");
  const signature = toHex(await hmac(await signingKey(config.secretAccessKey, dateStamp, config.region), stringToSign));

  const sentHeaders = {
    ...headers,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
    authorization: `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
  const url = `${config.endpoint}${path}${queryString ? `?${queryString}` : ""}`;
  return fetch(url, {
    method,
    headers: sentHeaders,
    body: method === "GET" || method === "HEAD" ? undefined : body,
  });
}