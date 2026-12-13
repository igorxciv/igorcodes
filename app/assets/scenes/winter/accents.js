// Winter scene, content accents: letter snow.
//
// Trace the loaded font once per glyph, then fit the snow to
// each heading. The real text stays intact and selectable.
const DENSITY = { name: 0.8, heading: 0.56 };
const EM = 192;
const PAD = 32;
const SVG = "http://www.w3.org/2000/svg";
const outlines = new Map();
const SNOWABLE = /^(?![ij])[\p{L}\p{N}&]$/u;
const QUOTES = /^["']|["']$/g;

const attached = new Map();
let measureContext = null;

// Small seeded generator (Park-Miller), so a heading keeps the same snow
// every time it is redrawn.
function createRandom(text) {
  let state = 1;
  for (const char of text) {
    state = (state * 31 + char.codePointAt(0)) % 2_147_483_647;
  }
  state = state || 1;

  return () => {
    state = (state * 16_807) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

function fontOf(heading) {
  const style = getComputedStyle(heading);
  const family = style.fontFamily.split(",")[0].trim().replace(QUOTES, "");
  return {
    family,
    size: Number.parseFloat(style.fontSize),
    // For document.fonts: the web font alone, no fallbacks.
    webFont: `${style.fontStyle} ${style.fontWeight} ${style.fontSize} "${family}"`,
    // For canvas measurement: exactly what the heading renders with.
    sample: `${style.fontStyle} ${style.fontWeight} ${EM}px ${style.fontFamily}`,
    rendered: `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
  };
}

// True only once the heading's web font has really loaded. fonts.check()
// alone also passes when no such font-face exists, and fonts.ready resolves
// when loading fails, so neither is proof on its own.
function isWebFontLoaded(font, text) {
  if (!document.fonts.check(font.webFont, text)) {
    return false;
  }
  return Array.from(document.fonts).some(
    (face) =>
      face.status === "loaded" &&
      face.family.replace(QUOTES, "") === font.family,
  );
}

// Read the first ink in each column above the letter's waist. A fixed
// sampling scale keeps the outline stable at small sizes and across zooms.
function traceLetter(context, char) {
  const { width } = context.canvas;
  context.clearRect(0, 0, width, EM);
  context.fillText(char, PAD, EM);
  const rows = Math.round(EM * 0.69);
  let data;
  try {
    data = context.getImageData(0, 0, width, rows).data;
  } catch {
    // Some privacy settings disable canvas readback. Keep the plain text.
    return [];
  }
  const heights = new Array(width).fill(Infinity);
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < rows; y++) {
      const alpha = data[(y * width + x) * 4 + 3];
      if (alpha > 8) {
        heights[x] = y + 1 - alpha / 255 - EM;
        break;
      }
    }
  }
  return ledges(heights);
}

// A steep side sheds snow. Gaps split the outline into separate surfaces
// so snow can't span the opening in a U or hang between two stems.
function ledges(heights) {
  const runs = [];
  let start = 0;
  for (let x = 0; x <= heights.length; x++) {
    if (
      Number.isFinite(heights[x]) &&
      (x === start || Math.abs(heights[x] - heights[x - 1]) < 1.3)
    ) {
      continue;
    }
    const rise = Math.abs(heights[start] - heights[x - 1]);
    if (x - start >= EM * 0.09 && rise < (x - start) * 0.48) {
      runs.push({ left: start - PAD, top: heights.slice(start, x) });
    }
    start = Number.isFinite(heights[x]) ? x : x + 1;
  }
  return runs;
}

// The lower edge beds into the ink. Above it the wind piles powder more
// deeply at one end, with little ridges and a thin blue edge underneath.
function drift({ left, top }, origin, { depth, wind, seed }) {
  // Leave some of the shoulder bare on the windward side.
  const start = Math.round(top.length * wind * wind * 0.12);
  const end = top.length - 1 - Math.round(top.length * (1 - seed) * 0.2);
  const length = end - start;
  const height = Math.min(length * 0.24, EM * (0.028 + depth * 0.068));
  const peak = seed * 6.28 + left * 0.07;
  const ridge = [];
  const base = [];
  const powder = [];
  const crest = [];
  const steps = Math.ceil(length / 2);
  for (let i = 0; i <= steps; i++) {
    const x = Math.round((i * length) / steps);
    const t = x / length;
    const edge = Math.min(
      1,
      x / (height * (1 + wind)),
      (length - x) / (height * (2.7 - wind)),
    );
    const taper = Math.sqrt(edge * (2 - edge));
    const swell =
      0.79 +
      (t - 0.5) * (wind - 0.5) * 1.05 +
      0.13 * Math.sin(t * 7 + peak) +
      0.07 * Math.sin(t * 16 - peak) +
      0.03 * Math.sin(x * 0.48 + peak);
    const rise = height * taper * swell;
    const px = origin.x + (left + start + x + 0.5) * origin.scale;
    const y = origin.y + top[start + x] * origin.scale;
    const point = (offset) =>
      `${px.toFixed(2)},${(y + offset * origin.scale).toFixed(2)}`;
    ridge.push(point(-rise));
    base.push(point(taper * (2.3 + 0.7 * Math.sin(x * 0.31 + peak))));
    powder.push(point(-rise * (0.05 + 0.08 * Math.cos(t * 12 + peak))));
    crest.push(point(-rise * (0.32 + 0.11 * Math.sin(t * 9 + peak))));
  }
  const upper = `M${ridge.join(" ")}`;
  return {
    base: `${upper} ${base.reverse().join(" ")}Z`,
    powder: `${upper} ${powder.reverse().join(" ")}Z`,
    crest: `${upper} ${crest.reverse().join(" ")}Z`,
  };
}

function prepareCanvas(font) {
  if (!measureContext) {
    const canvas = document.createElement("canvas");
    canvas.width = EM * 2;
    canvas.height = EM;
    measureContext = canvas.getContext("2d", { willReadFrequently: true });
  }
  if (!measureContext) {
    return null;
  }
  measureContext.font = font.rendered;
  const metrics = measureContext.measureText("Hg");
  const ascent = metrics.fontBoundingBoxAscent;
  const baseline = ascent / (ascent + metrics.fontBoundingBoxDescent);
  measureContext.font = font.sample;
  return baseline;
}

function letterSnow(char, font, origin, weather) {
  const key = font.sample + char;
  if (!outlines.has(key)) {
    outlines.set(key, traceLetter(measureContext, char));
  }
  // Narrow stems catch only an occasional dusting.
  return outlines
    .get(key)
    .filter((run) => run.top.length > EM * 0.16 || weather.seed < 0.36)
    .map((run) => drift(run, origin, weather));
}

function measureSnow(heading, density, font) {
  const baseline = prepareCanvas(font);
  if (!Number.isFinite(baseline)) {
    return [];
  }
  const box = heading.getBoundingClientRect();
  const random = createRandom(heading.textContent);
  const range = document.createRange();
  const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
  const snow = [];

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (let index = 0; index < node.data.length; index++) {
      const char = node.data[index];
      const weather = {
        chance: random(),
        depth: random(),
        wind: random(),
        seed: random(),
      };
      if (!SNOWABLE.test(char) || weather.chance > density) {
        continue;
      }
      range.setStart(node, index);
      range.setEnd(node, index + 1);
      const [rect] = range.getClientRects();
      if (!rect?.width) {
        continue;
      }
      const origin = {
        x: rect.left - box.left,
        y: rect.top - box.top + rect.height * baseline,
        scale: font.size / EM,
      };
      snow.push(...letterSnow(char, font, origin, weather));
    }
  }
  return snow;
}

function renderSnow(overlay, snow) {
  const layers = ["base", "powder", "crest"].map((layer) => {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", snow.map((part) => part[layer]).join(""));
    return path;
  });
  overlay.replaceChildren(...layers);
}

function attach(heading, density) {
  const originalText = heading.textContent;
  const overlay = document.createElementNS(SVG, "svg");
  overlay.setAttribute("aria-hidden", "true");
  overlay.setAttribute("focusable", "false");
  overlay.dataset.winterSnow = "";

  let isDetached = false;

  const draw = () => {
    // The font may finish loading after the snow was taken off.
    const font = fontOf(heading);
    if (isDetached || !isWebFontLoaded(font, originalText)) {
      return;
    }
    renderSnow(overlay, measureSnow(heading, density, font));
    if (!overlay.isConnected) {
      heading.append(overlay);
      // Next frame, so the opacity transition has a start state to run from.
      requestAnimationFrame(() => {
        overlay.dataset.settled = "";
      });
    }
  };

  // Redraw whenever the heading's box changes: resize, zoom, text spacing,
  // or the web font swapping in.
  const resizeObserver = new ResizeObserver(draw);
  // If the text itself changes (a translation tool), the measurements no
  // longer mean anything: take the snow off this heading for good.
  const textObserver = new MutationObserver(() => {
    if (heading.textContent !== originalText) {
      detach();
    }
  });

  function detach() {
    isDetached = true;
    resizeObserver.disconnect();
    textObserver.disconnect();
    document.fonts.removeEventListener("loadingdone", draw);
    overlay.remove();
  }

  resizeObserver.observe(heading);
  textObserver.observe(heading, {
    characterData: true,
    childList: true,
    subtree: true,
  });
  document.fonts.addEventListener("loadingdone", draw);
  // If the font never loads there is no letter snow.
  document.fonts.load(fontOf(heading).webFont, originalText).then(draw, () => {
    // The font failed to load: no letter snow.
  });

  return detach;
}

export function apply() {
  for (const heading of document.querySelectorAll("[data-scene-accent]")) {
    const density = DENSITY[heading.dataset.sceneAccent];
    if (density && !attached.has(heading)) {
      attached.set(heading, attach(heading, density));
    }
  }
}

export function remove() {
  for (const detach of attached.values()) {
    detach();
  }
  attached.clear();
  outlines.clear();
}
