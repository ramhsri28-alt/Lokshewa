import { OMR_LAYOUT } from '../../shared/constants/omr';

/**
 * The printed machine-readable identity block.
 *
 * A short base32 token plus the page number and page count is printed as a
 * 12 x 8 grid of solid cells. This is not a QR code. It is a small, deliberately
 * simple block that the detector can read from the same corrected image it uses
 * for the bubbles, with a checksum. A wrong, damaged or unreadable block stops
 * evaluation instead of guessing.
 */

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const TOKEN_LENGTH = 12;
const BIT_COUNT = OMR_LAYOUT.idColumns * OMR_LAYOUT.idRows; // 96
const PAYLOAD_BITS = 61 + 8 + 8; // orientation + token + page + pageCount
const CRC_BITS = 16;

export function isOmrToken(value: string): boolean {
  if (value.length !== TOKEN_LENGTH) return false;
  return [...value].every((character) => ALPHABET.includes(character));
}

export function randomOmrToken(random: () => number = Math.random): string {
  let token = '';
  for (let index = 0; index < TOKEN_LENGTH; index += 1) {
    token += ALPHABET[Math.floor(random() * ALPHABET.length)] ?? '0';
  }
  return token;
}

/** CRC-16/CCITT-FALSE over the ASCII bytes of `value`. */
export function crc16(value: string): number {
  let crc = 0xffff;
  for (let index = 0; index < value.length; index += 1) {
    crc ^= value.charCodeAt(index) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

function tokenBits(token: string): number[] {
  const bits: number[] = [];
  for (const character of token) {
    const value = ALPHABET.indexOf(character);
    const safe = value < 0 ? 0 : value;
    for (let shift = 4; shift >= 0; shift -= 1) {
      bits.push((safe >> shift) & 1);
    }
  }
  return bits;
}

export interface OmrIdPayload {
  token: string;
  page: number;
  pageCount: number;
}

/** Bits in reading order: row by row, left to right. 1 means a black cell. */
export function encodeIdBits(payload: OmrIdPayload): string {
  const token = isOmrToken(payload.token) ? payload.token : payload.token.padEnd(TOKEN_LENGTH, '0').slice(0, TOKEN_LENGTH);
  const bits: number[] = [1, ...tokenBits(token)];

  for (let shift = 7; shift >= 0; shift -= 1) bits.push((payload.page >> shift) & 1);
  for (let shift = 7; shift >= 0; shift -= 1) bits.push((payload.pageCount >> shift) & 1);

  const checksum = crc16(`${token}|${payload.page}|${payload.pageCount}`);
  for (let shift = 15; shift >= 0; shift -= 1) bits.push((checksum >> shift) & 1);

  while (bits.length < BIT_COUNT) bits.push(0);
  return bits.slice(0, BIT_COUNT).join('');
}

export type OmrIdDecodeResult =
  | { ok: true; payload: OmrIdPayload; blackRatio: number }
  | { ok: false; reason: string; blackRatio: number };

/**
 * Decode a sampled block. `bits` holds one boolean per cell: true means the cell
 * looked dark. A damaged block is reported, never repaired into a guess.
 */
export function decodeIdBits(bits: readonly boolean[]): OmrIdDecodeResult {
  const blackRatio = bits.length === 0 ? 0 : bits.filter(Boolean).length / bits.length;
  if (bits.length !== BIT_COUNT) {
    return { ok: false, reason: 'The identity block is incomplete.', blackRatio };
  }
  if (!bits[0]) {
    return { ok: false, reason: 'The identity block orientation cell is missing.', blackRatio };
  }

  let index = 1;
  let token = '';
  for (let character = 0; character < TOKEN_LENGTH; character += 1) {
    let value = 0;
    for (let bit = 0; bit < 5; bit += 1) {
      value = (value << 1) | (bits[index] ? 1 : 0);
      index += 1;
    }
    token += ALPHABET[value] ?? '';
  }

  let page = 0;
  for (let bit = 0; bit < 8; bit += 1) {
    page = (page << 1) | (bits[index] ? 1 : 0);
    index += 1;
  }
  let pageCount = 0;
  for (let bit = 0; bit < 8; bit += 1) {
    pageCount = (pageCount << 1) | (bits[index] ? 1 : 0);
    index += 1;
  }
  let checksum = 0;
  for (let bit = 0; bit < CRC_BITS; bit += 1) {
    checksum = (checksum << 1) | (bits[index] ? 1 : 0);
    index += 1;
  }

  if (PAYLOAD_BITS + CRC_BITS > BIT_COUNT) {
    return { ok: false, reason: 'The identity block layout is invalid.', blackRatio };
  }
  if (!isOmrToken(token)) {
    return { ok: false, reason: 'The identity token is malformed.', blackRatio };
  }
  if (checksum !== crc16(`${token}|${page}|${pageCount}`)) {
    return { ok: false, reason: 'The identity checksum does not match.', blackRatio };
  }
  if (page < 1 || pageCount < 1 || page > pageCount) {
    return { ok: false, reason: 'The page number in the identity block is not valid.', blackRatio };
  }

  return { ok: true, payload: { token, page, pageCount }, blackRatio };
}
