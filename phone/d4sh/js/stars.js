// Calm mode's starfield, the same as the desktop's (resonance/starfield.py):
// faint ASCII marks scattered over the screen, a quarter of them specks of
// the accent colour, with 2% re-rolled every 200ms so it gently twinkles.
// Drawn on a canvas, so a twinkle only redraws the cells that change.
const MARKS = ".,`'-:;~+*";
const DENSITY = 0.2;
const TWINKLE_MS = 200;
const TWINKLE_SHARE = 0.02;
const SPECK_SHARE = 0.25;
const CELL = [10, 16];
const FONT_PX = 11;
const STAGE = [1024, 600];

function hexToRgb(hex) {
  const value = parseInt(hex.replace("#", "").slice(0, 6), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

// Two depths of star: the faint grey, and one further back.
function greys() {
  const style = getComputedStyle(document.documentElement);
  const star = hexToRgb(style.getPropertyValue("--faint").trim() || "#4D4E47");
  const paper = hexToRgb(style.getPropertyValue("--background").trim() || "#121311");
  const back = star.map((channel, index) => Math.round(channel + (paper[index] - channel) * 0.45));
  return [`rgb(${star})`, `rgb(${star})`, `rgb(${back})`];
}

export class Stars {
  constructor(canvas) {
    this.canvas = canvas;
    this.timer = null;
    this.columns = Math.ceil(STAGE[0] / CELL[0]);
    this.rows = Math.ceil(STAGE[1] / CELL[1]);
  }

  // specks: the accent colours to sprinkle in (common.js specksFor).
  start(specks) {
    this.stop();
    const ratio = Math.max(1, Math.round(window.devicePixelRatio || 1));
    this.canvas.width = STAGE[0] * ratio;
    this.canvas.height = STAGE[1] * ratio;
    this.draw = this.canvas.getContext("2d");
    this.draw.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.draw.font = `${FONT_PX}px ${getComputedStyle(document.documentElement).getPropertyValue("--mono") || "monospace"}`;
    this.draw.textAlign = "center";
    this.draw.textBaseline = "middle";
    this.greys = greys();
    this.specks = specks;
    // A theme can bring its own marks (--star-marks, e.g. cute's hearts).
    const own = getComputedStyle(document.documentElement).getPropertyValue("--star-marks").trim().replace(/^["']|["']$/g, "");
    this.marks = own || MARKS;
    for (let row = 0; row < this.rows; row += 1) {
      for (let column = 0; column < this.columns; column += 1) this.reroll(column, row);
    }
    this.timer = setInterval(() => this.twinkle(), TWINKLE_MS);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }

  reroll(column, row) {
    const [width, height] = CELL;
    this.draw.clearRect(column * width, row * height, width, height);
    if (Math.random() >= DENSITY) return;
    const pool = Math.random() < SPECK_SHARE ? this.specks : this.greys;
    this.draw.fillStyle = pool[Math.floor(Math.random() * pool.length)];
    const marks = [...this.marks];
    this.draw.fillText(marks[Math.floor(Math.random() * marks.length)], (column + 0.5) * width, (row + 0.5) * height);
  }

  twinkle() {
    const count = Math.round(this.columns * this.rows * TWINKLE_SHARE);
    for (let index = 0; index < count; index += 1) {
      this.reroll(Math.floor(Math.random() * this.columns), Math.floor(Math.random() * this.rows));
    }
  }
}
