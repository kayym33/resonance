// Album art as dithered glyphs with the little pixel figure, a browser port
// of resonance/ascii_art.render_ascii_art. Drawn on a canvas; if the image
// can't be read (no CORS), the caller shows the plain image instead.

const GLYPH_RAMP = " .`:-~=+*xo#%@";
const NIGHT_GAMMA = 1.8;
const NIGHT_DENSITY_CAP = 0.7;
const ART_SPECK_SHARE = 0.18;
const CELL = [5, 8];
const FIGURE = ["..oo..", "..oo..", ".OooO.", "o.oo.o", "..oo..", ".o..o.", ".o..o."];

// A small seeded random, so a track always dithers the same way.
function seeded(seed) {
  let h = 1779033703 ^ String(seed).length;
  for (const char of String(seed)) {
    h = Math.imul(h ^ char.charCodeAt(0), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

function rgb(hex) {
  const value = parseInt(hex.replace("#", ""), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function blend(a, b, amount) {
  return `rgb(${a.map((part, index) => Math.round(part + (b[index] - part) * amount)).join(",")})`;
}

export function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("art didn't load"));
    image.src = url;
  });
}

// Greys for each cell, 0 (black) to 1 (white), stretched to the full range
// with the darkest and lightest 2% clipped, like autocontrast(cutoff=2).
// Throws if the image can't be read.
function tones(image, columns, rows) {
  const scratch = document.createElement("canvas");
  scratch.width = columns;
  scratch.height = rows;
  const context = scratch.getContext("2d", { willReadFrequently: true });
  // Crop to a centred square, like ImageOps.fit.
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, columns, rows);
  const pixels = context.getImageData(0, 0, columns, rows).data;
  const greys = [];
  for (let index = 0; index < pixels.length; index += 4) {
    greys.push((pixels[index] * 299 + pixels[index + 1] * 587 + pixels[index + 2] * 114) / 255000);
  }
  const sorted = [...greys].sort((a, b) => a - b);
  const low = sorted[Math.floor(sorted.length * 0.02)];
  const high = sorted[Math.ceil(sorted.length * 0.98) - 1];
  const range = high - low || 1;
  return greys.map((grey) => Math.max(0, Math.min(1, (grey - low) / range)));
}

// Draws onto canvas (square, `size` CSS pixels). colors: {background, ink,
// muted, specks: [..], figure: [one per figure row]}.
export function drawArt(canvas, image, { seed, size, night, colors }) {
  const scale = window.devicePixelRatio || 1;
  const [cellWidth, cellHeight] = CELL;
  const columns = Math.floor(size / cellWidth);
  const rows = Math.floor(size / cellHeight);
  const grid = image ? tones(image, columns, rows) : null;

  canvas.width = size * scale;
  canvas.height = size * scale;
  const context = canvas.getContext("2d");
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.fillStyle = colors.background;
  context.fillRect(0, 0, size, size);
  context.font = `${cellHeight + 1}px ui-monospace, "DejaVu Sans Mono", "Droid Sans Mono", monospace`;
  context.textBaseline = "top";

  const random = seeded(seed);
  const speckRandom = seeded(`${seed}-specks`);
  const ink = rgb(colors.ink);
  const muted = rgb(colors.muted);
  const last = GLYPH_RAMP.length - 1;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < columns; x += 1) {
      // No image: a soft field of marks, denser towards the bottom.
      let darkness = grid ? grid[y * columns + x] : 1 - (y / rows) * 0.5;
      if (grid && night) darkness = darkness ** NIGHT_GAMMA * NIGHT_DENSITY_CAP;
      else darkness = 1 - darkness;
      darkness += random() * 0.24 - 0.12;
      // Dissolve the edges into scattered marks.
      const dx = ((x + 0.5) / columns) * 2 - 1;
      const dy = ((y + 0.5) / rows) * 2 - 1;
      const edge = Math.max(Math.abs(dx), Math.abs(dy));
      if (edge > 0.78 && random() < (edge - 0.78) * 4) darkness *= random() * 0.5;
      const index = Math.max(0, Math.min(last, Math.round(darkness * last)));
      if (index === 0) continue;
      context.fillStyle = speckRandom() < ART_SPECK_SHARE
        ? colors.specks[Math.floor(speckRandom() * colors.specks.length)]
        : blend(muted, ink, index / last);
      context.fillText(GLYPH_RAMP[index], x * cellWidth, y * cellHeight - 1);
    }
  }
  drawFigure(context, size, colors);
}

function drawFigure(context, size, colors) {
  const pixel = Math.max(2, Math.floor(size / 60));
  const left = Math.round(size * 0.18);
  const bottom = Math.round(size * 0.86);
  const top = bottom - FIGURE.length * pixel;
  const width = FIGURE[0].length * pixel;
  context.fillStyle = colors.background;
  context.fillRect(left - pixel, top - pixel, width + pixel * 2, FIGURE.length * pixel + pixel * 2);
  FIGURE.forEach((row, rowIndex) => {
    const fill = rgb(colors.figure[rowIndex]);
    [...row].forEach((cell, columnIndex) => {
      if (cell === ".") return;
      // "O" marks the shaded shoulders.
      context.fillStyle = cell === "O" ? blend(fill, [0, 0, 0], 0.22) : `rgb(${fill.join(",")})`;
      context.fillRect(left + columnIndex * pixel, top + rowIndex * pixel, pixel, pixel);
    });
  });
}
