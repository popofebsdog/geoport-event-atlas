// Validate frame structure and LZW lengths without allocating decoded images.
export function validateGifBytes(bytes) {
  const invalid = () => {
    throw new Error(
      "GIF 格式或尺寸無效（最多 1 MiB、單邊 8192、總像素 16777216）",
    );
  };
  if (
    !(bytes instanceof Uint8Array) ||
    bytes.length < 14 ||
    bytes.length > 1024 * 1024 ||
    !["GIF87a", "GIF89a"].includes(String.fromCharCode(...bytes.subarray(0, 6)))
  )
    invalid();
  const u16 = (offset) => bytes[offset] | (bytes[offset + 1] << 8);
  const validSize = (width, height) =>
    width > 0 &&
    height > 0 &&
    width <= 8192 &&
    height <= 8192 &&
    width * height <= 16777216;
  const width = u16(6),
    height = u16(8);
  if (!validSize(width, height)) invalid();
  let offset = 13 + (bytes[10] & 0x80 ? 3 * 2 ** ((bytes[10] & 7) + 1) : 0),
    frames = 0;
  const blocks = (required = false) => {
    let count = 0, length = 0;
    const chunks = [];
    while (offset < bytes.length) {
      const size = bytes[offset++];
      if (!size) {
        if (required && !count) invalid();
        if (!required) return;
        const data = new Uint8Array(length);
        let cursor = 0;
        for (const chunk of chunks) { data.set(chunk, cursor); cursor += chunk.length; }
        return data;
      }
      if (offset + size > bytes.length) invalid();
      if (required) { chunks.push(bytes.subarray(offset, offset + size)); length += size; }
      offset += size;
      count++;
    }
    invalid();
  };
  while (offset < bytes.length) {
    const type = bytes[offset++];
    if (type === 0x3b) {
      if (!frames || offset !== bytes.length) invalid();
      return { width, height };
    }
    if (type === 0x21) {
      if (offset >= bytes.length) invalid();
      const label = bytes[offset++];
      if (label === 0xf9) {
        if (offset + 6 > bytes.length || bytes[offset] !== 4 || bytes[offset + 5] !== 0) invalid();
        offset += 6;
      } else {
        if ((label === 0xff && bytes[offset] !== 11) || (label === 0x01 && bytes[offset] !== 12)) invalid();
        blocks();
      }
    } else if (type === 0x2c) {
      if (offset + 9 > bytes.length) invalid();
      const left = u16(offset),
        top = u16(offset + 2),
        frameWidth = u16(offset + 4),
        frameHeight = u16(offset + 6),
        packed = bytes[offset + 8];
      if (
        !validSize(frameWidth, frameHeight) ||
        left + frameWidth > width ||
        top + frameHeight > height
      )
        invalid();
      offset += 9 + (packed & 0x80 ? 3 * 2 ** ((packed & 7) + 1) : 0);
      if (offset >= bytes.length || bytes[offset] < 2 || bytes[offset] > 8)
        invalid();
      const minimum = bytes[offset++];
      validateLzw(blocks(true), minimum, frameWidth * frameHeight, invalid);
      frames++;
    } else invalid();
  }
  invalid();
}

function validateLzw(data, minimum, expected, invalid) {
  const clear = 1 << minimum, end = clear + 1, lengths = new Uint32Array(4096);
  lengths.fill(1, 0, clear);
  let size = minimum + 1, next = end + 1, previous = -1, bit = 0, pixels = 0;
  while (bit + size <= data.length * 8) {
    let code = 0;
    for (let index = 0; index < size; index++, bit++) code |= ((data[bit >> 3] >> (bit & 7)) & 1) << index;
    if (code === clear) { size = minimum + 1; next = end + 1; previous = -1; continue; }
    if (code === end) { if (pixels !== expected) invalid(); return; }
    const length = code < next ? lengths[code] : code === next && previous >= 0 ? lengths[previous] + 1 : 0;
    if (!length || (pixels += length) > expected) invalid();
    if (previous >= 0 && next < 4096) {
      lengths[next++] = lengths[previous] + 1;
      if (next === 1 << size && size < 12) size++;
    }
    previous = code;
  }
  invalid();
}
