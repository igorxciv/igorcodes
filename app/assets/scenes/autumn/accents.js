// A single fallen leaf on a capital. The text remains intact and selectable.
const SVG = "http://www.w3.org/2000/svg";
const QUOTES = /^["']|["']$/g;
const BOX_MARGIN = 2;
const attached = new Map();
let measureContext = null;

// Each silhouette is drawn in a 100 × 80 box. The lower lobes fold over
// the shoulder of the letter, with a single stem curling away from it.
const MAPLE = {
  outline:
    "M73 40Q72 32 79 21L70 23L72 15Q63 20 58 29Q55 31 54 27L52 11L48 16L39 2L37 11L29 8L36 27Q37 31 33 29L20 25L22 31L9 32L14 37Q9 43 1 47Q10 47 18 51L16 55L29 53L28 58L43 50Q47 49 44 54L36 68L43 66L46 78L54 66L58 69L60 53Q61 49 64 52L75 59L74 53L83 52Q75 47 73 40Z",
  fold: "M1 47Q36 38 73 40Q75 47 83 52L74 53L75 59L64 52Q61 49 60 53L58 69L54 66L46 78L43 66L36 68L44 54Q47 49 43 50L28 58L29 53L16 55L18 51Q10 47 1 47Z",
  glint:
    "M39 2Q43 24 69 40L55 34L36 27L29 8L37 11ZM46 78Q56 52 71 40L60 53L58 69L54 66ZM1 47L14 37L9 32L22 31L41 41Q18 41 1 47Z",
  veins:
    "M72 40Q49 28 40 6M55 29L35 14M48 22L48 16M69 37L73 24M66 40Q53 47 46 73M55 55L41 64M36 41L20 33M44 40L25 50M71 41L76 50",
  stem: "M6 46Q32 39 70 39C80 37 88 31 96 21Q100 20 98 24Q87 38 71 41Q39 40 6 46Z",
};

const BIRCH = {
  outline:
    "M24 48Q25 37 36 29L36 32Q45 22 57 22L55 25Q66 20 73 21Q86 21 99 7Q95 21 88 29L91 29Q86 36 77 40L80 41Q74 49 61 51L63 53Q48 61 32 55Z",
  fold: "M24 48Q78 41 99 7Q95 21 88 29L91 29Q86 36 77 40L80 41Q74 49 61 51L63 53Q48 61 32 55Z",
  glint:
    "M24 48Q25 37 36 29L36 32Q45 22 57 22Q47 25 45 44ZM65 36Q88 26 99 7Q87 29 77 40Z",
  veins:
    "M38 46Q39 36 50 27M52 41Q55 30 65 24M65 36L74 24M39 46Q48 52 58 52M54 41Q64 45 75 42",
  stem: "M1 41Q2 38 5 39Q17 48 30 46Q75 40 97 10Q79 39 31 49Q15 50 1 41Z",
};

// Width in em, and the point in the viewBox that sits on the letter.
const LEAVES = {
  name: { shape: MAPLE, widthEm: 0.59, x: 59, y: 54 },
  heading: { shape: BIRCH, widthEm: 0.52, x: 45, y: 56 },
};

function fontOf(heading) {
  const style = getComputedStyle(heading);
  const family = style.fontFamily.split(",")[0].trim().replace(QUOTES, "");
  return {
    family,
    size: Number.parseFloat(style.fontSize),
    // For document.fonts: the web font alone, no fallbacks.
    webFont: `${style.fontStyle} ${style.fontWeight} ${style.fontSize} "${family}"`,
    // For canvas measurement: exactly what the heading renders with.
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

// Every visible character of the heading where it really sits (wrapping,
// kerning, letter-spacing and zoom included), with the box of its ink.
function measureGlyphs(heading) {
  const font = fontOf(heading);
  measureContext ??= document.createElement("canvas").getContext("2d");
  if (!measureContext) {
    return { glyphs: [], size: font.size };
  }
  measureContext.font = font.rendered;
  const fontBox = measureContext.measureText("Hg");
  const ascent = fontBox.fontBoundingBoxAscent;
  const descent = fontBox.fontBoundingBoxDescent;

  const range = document.createRange();
  const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
  const glyphs = [];

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (let index = 0; index < node.data.length; index++) {
      const char = node.data[index];
      range.setStart(node, index);
      range.setEnd(node, index + 1);
      const [rect] = range.getClientRects();
      if (!rect?.width || !char.trim()) {
        continue;
      }
      const ink = measureContext.measureText(char);
      // The range rect spans the font's ascent and descent, which places
      // the baseline; the ink box then comes from the glyph's own metrics.
      const baseline = rect.top + (rect.height * ascent) / (ascent + descent);
      glyphs.push({
        char,
        left: rect.left - ink.actualBoundingBoxLeft,
        right: rect.left + ink.actualBoundingBoxRight,
        top: baseline - ink.actualBoundingBoxAscent,
        bottom: baseline + ink.actualBoundingBoxDescent,
      });
    }
  }

  return { glyphs, size: font.size };
}

const overlaps = (first, second) =>
  first.left < second.right &&
  second.left < first.right &&
  first.top < second.bottom &&
  second.top < first.bottom;

// The room a heading's leaves must stay inside: its section's box, within
// the viewport.
function roomFor(heading) {
  const section = (
    heading.closest("section") ?? heading
  ).getBoundingClientRect();
  const viewWidth = document.documentElement.clientWidth;
  return {
    left: Math.max(section.left, 0) + BOX_MARGIN,
    right: Math.min(section.right, viewWidth) - BOX_MARGIN,
    top: section.top + BOX_MARGIN,
  };
}

// One broad capital per heading keeps the leaf clear of lowercase accents
// and dots. A round shoulder needs a deeper overlap than a flat top.
const ROUND = /[CGOS]/;
const FLAT = /[EFHNPTW]/;

function positionLeaf(heading, leaf) {
  const { glyphs, size } = measureGlyphs(heading);
  const room = roomFor(heading);
  const width = size * leaf.widthEm;
  const height = width * 0.8;
  for (const glyph of glyphs.reverse()) {
    const round = ROUND.test(glyph.char);
    if (!(round || FLAT.test(glyph.char))) {
      continue;
    }
    const inset = round ? (glyph.right - glyph.left) * 0.28 : size * 0.075;
    const left = glyph.left + inset - (width * leaf.x) / 100;
    const top =
      glyph.top + size * (round ? 0.05 : 0.026) - (width * leaf.y) / 100;
    const box = { left, top, right: left + width, bottom: top + height };
    if (left < room.left || box.right > room.right || top < room.top) {
      continue;
    }
    if (glyphs.some((other) => other !== glyph && overlaps(box, other))) {
      continue;
    }
    return { left, top, width, height };
  }
  return null;
}

// Each heading owns its gradient so removing one never breaks the others.
let gradientId = 0;
function createLeaf(shape) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 100 80");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("aria-hidden", "true");
  svg.dataset.autumnLeaf = "";

  const gradient = document.createElementNS(SVG, "linearGradient");
  gradient.id = `autumn-leaf-${++gradientId}`;
  gradient.setAttribute("x1", "35%");
  gradient.setAttribute("x2", "55%");
  gradient.setAttribute("y2", "100%");
  for (const offset of [0, 0.5, 1]) {
    const stop = document.createElementNS(SVG, "stop");
    stop.setAttribute("offset", String(offset));
    gradient.append(stop);
  }
  svg.append(gradient);
  for (const [part, d] of Object.entries(shape)) {
    const path = document.createElementNS(SVG, "path");
    path.dataset.part = part;
    path.setAttribute("d", d);
    if (part === "outline") {
      path.setAttribute("fill", `url(#${gradient.id})`);
    }
    svg.append(path);
  }
  return svg;
}

function attach(heading, design) {
  const originalText = heading.textContent;
  const overlay = createLeaf(design.shape);

  let isDetached = false;

  const draw = () => {
    // The font may finish loading after the leaves were taken off, and a
    // heading removed from the page has no font to check.
    const isGone = isDetached || !heading.isConnected;
    if (isGone || !isWebFontLoaded(fontOf(heading), originalText)) {
      return;
    }
    const leaf = positionLeaf(heading, design);
    if (!leaf) {
      overlay.remove();
      return;
    }
    const origin = heading.getBoundingClientRect();
    overlay.style.left = `${leaf.left - origin.left}px`;
    overlay.style.top = `${leaf.top - origin.top}px`;
    overlay.style.width = `${leaf.width}px`;
    overlay.style.height = `${leaf.height}px`;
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
  // longer mean anything: take the leaves off this heading for good.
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
  // If the font never loads there are no leaves.
  document.fonts.load(fontOf(heading).webFont, originalText).then(draw, () => {
    // The font failed to load: no leaves.
  });

  return detach;
}

export function apply() {
  for (const heading of document.querySelectorAll("[data-scene-accent]")) {
    const hook = heading.dataset.sceneAccent;
    if (Object.hasOwn(LEAVES, hook) && !attached.has(heading)) {
      attached.set(heading, attach(heading, LEAVES[hook]));
    }
  }
}

export function remove() {
  for (const detach of attached.values()) {
    detach();
  }
  attached.clear();
}
