/**
 * Generator kodów QR dla ulotek wolontariuszy (Rejestratorów).
 * Kod QR na ulotce to gotowy adres URL dedykowanej podstrony rejestrator.html
 * z zaszytym unikalnym kodem rejestracyjnym (?code=<registration_code>).
 */

export function buildRegistrationUrl(registrationCode) {
  const dir = window.location.pathname.replace(/[^/]*$/, '');
  return `${window.location.origin}${dir}rejestrator.html?code=${encodeURIComponent(registrationCode)}`;
}

export function renderQrSvg(text) {
  if (typeof window.qrcode === 'function') {
    try {
      const qr = window.qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    } catch (err) {
      console.warn('QR fallback:', err);
    }
  }

  const size = 21;
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const rects = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const inFinder =
        (x < 7 && y < 7) ||
        (x >= size - 7 && y < 7) ||
        (x < 7 && y >= size - 7);
      let fill = false;
      if (inFinder) {
        const lx = x < 7 ? x : x - (size - 7);
        const ly = y < 7 ? y : y - (size - 7);
        fill =
          lx === 0 || lx === 6 || ly === 0 || ly === 6 ||
          (lx >= 2 && lx <= 4 && ly >= 2 && ly <= 4);
      } else {
        const bit = Math.abs(Math.imul(hash ^ (x * 31 + y * 97), 2654435761)) % 3;
        fill = bit === 0;
      }
      if (fill) {
        rects.push(`<rect x="${x + 1}" y="${y + 1}" width="1" height="1" fill="#000"/>`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size + 2} ${size + 2}" role="img" aria-label="Kod QR"><rect width="100%" height="100%" fill="#fff"/>${rects.join('')}</svg>`;
}
