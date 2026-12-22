/** Returns the photo without its hidden details, such as where and when it was taken. Null when it isn't a readable JPEG. */
export function cleanJpeg(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  const keep = [b.subarray(0, 2)]; let i = 2, seen = false;
  while (i + 1 < b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m === 0xd9) { keep.push(b.subarray(i, i + 2)); return seen ? Buffer.concat(keep) : null; } // the end; anything after it is dropped
    if (i + 4 > b.length) return null;
    let end = i + 2 + b.readUInt16BE(i + 2);
    if (end > b.length || end < i + 4) return null;
    if (m === 0xda) { // picture data runs until the next real marker
      seen = true;
      while (end + 1 < b.length && !(b[end] === 0xff && b[end + 1] !== 0 && !(b[end + 1] >= 0xd0 && b[end + 1] <= 0xd7))) end++;
    }
    const hidden = (m >= 0xe1 && m <= 0xef && m !== 0xee && !(m === 0xe2 && b.toString('latin1', i + 4, i + 15) === 'ICC_PROFILE')) || m === 0xfe;
    if (!hidden) keep.push(b.subarray(i, end));
    i = end;
  }
  return null;
}
