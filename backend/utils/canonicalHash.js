const { ethers } = require('ethers');

/**
 * RFC 8785 JSON Canonicalization Scheme (JCS) Implementation
 *
 * Requirements:
 * - Keys must be sorted strictly by UTF-16 code units (lexicographical order).
 * - No whitespace around separators (colons, commas).
 * - Numbers serialized with ECMAScript canonical representation (no leading zeros, normalized).
 * - Strings escaped according to standard JSON grammar.
 * - Objects and arrays recursively canonicalized.
 * - Null and boolean values serialized as "null", "true", "false".
 * - Undefined values in object properties are omitted.
 */
function canonicalize(object) {
  if (object === null) {
    return 'null';
  }

  if (typeof object === 'number') {
    if (!Number.isFinite(object)) {
      throw new TypeError('NaN or Infinity cannot be canonicalized to JSON');
    }
    return JSON.stringify(object);
  }

  if (typeof object === 'boolean') {
    return object ? 'true' : 'false';
  }

  if (typeof object === 'string') {
    return JSON.stringify(object);
  }

  if (typeof object === 'bigint') {
    return object.toString();
  }

  if (Array.isArray(object)) {
    const elements = object.map((elem) => {
      const val = elem === undefined ? null : elem;
      return canonicalize(val);
    });
    return `[${elements.join(',')}]`;
  }

  if (typeof object === 'object') {
    // If it has a toJSON method (like Date or Mongoose ObjectId), convert first
    if (typeof object.toJSON === 'function') {
      return canonicalize(object.toJSON());
    }

    const keys = Object.keys(object).sort();
    const entries = [];

    for (const key of keys) {
      const value = object[key];
      // JCS omits undefined properties
      if (value !== undefined && typeof value !== 'function' && typeof value !== 'symbol') {
        const canonicalKey = JSON.stringify(key);
        const canonicalValue = canonicalize(value);
        entries.push(`${canonicalKey}:${canonicalValue}`);
      }
    }

    return `{${entries.join(',')}}`;
  }

  return 'null';
}

/**
 * Computes deterministic Keccak-256 hash of a canonicalized JSON string.
 * @param {string} canonicalString RFC 8785 canonical string
 * @returns {string} 0x-prefixed 32-byte hex hash string
 */
function computeKeccak256(canonicalString) {
  const bytes = ethers.toUtf8Bytes(canonicalString);
  return ethers.keccak256(bytes);
}

/**
 * Strips personally identifiable information (PII) before building blockchain audit payload.
 * Sensitive data such as plain passwords, phone numbers, email addresses, exact residential street addresses
 * are never committed to public or on-chain audit payloads.
 */
function sanitizeAuditData(data) {
  if (!data || typeof data !== 'object') return data;

  const sanitized = { ...data };
  const sensitiveKeys = [
    'password',
    'passwordHash',
    'token',
    'refreshToken',
    'phone',
    'email',
    'address',
    'street',
    'accountNumber',
    'ifscCode'
  ];

  for (const key of Object.keys(sanitized)) {
    if (sensitiveKeys.includes(key)) {
      delete sanitized[key];
    } else if (typeof sanitized[key] === 'object' && sanitized[key] !== null) {
      sanitized[key] = sanitizeAuditData(sanitized[key]);
    }
  }

  return sanitized;
}

module.exports = {
  canonicalize,
  computeKeccak256,
  sanitizeAuditData
};
