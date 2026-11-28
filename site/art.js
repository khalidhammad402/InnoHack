// Drawings for the screens: line icons and the dimensioned sketches on the Recipes page.
// Everything is inline SVG, so the site needs no image files and no network.

const ICONS = {
  play: '<path d="M7 5.5v13l11-6.5z"/>',
  screen: '<rect x="3.5" y="5" width="17" height="11" rx="2"/><path d="M9 20h6M12 16v4"/>',
  guide: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.1"/><circle cx="4.5" cy="12" r="1.1"/><circle cx="4.5" cy="18" r="1.1"/>',
  reset: '<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4v4.5h4.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4.5M12 17.4v.1"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  doc: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/>',
  back: '<path d="M14.5 6l-6 6 6 6"/>',
  next: '<path d="M9.5 6l6 6-6 6"/>',
  up: '<path d="M6 14.5l6-6 6 6"/>',
  spark: '<path d="M11 3l1.9 5.6L18.5 10.5l-5.6 1.9L11 18l-1.9-5.6L3.5 10.5l5.6-1.9z"/><path d="M19 16v4M17 18h4"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  unlock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.6-1.7"/>',
  shield: '<path d="M12 3l7.5 3v5.5c0 4.6-3 8-7.5 9.5-4.5-1.500-7.500-4.900-7.500-9.500V6z"/><path d="M8.800 12.200l2.300 2.300 4.200-4.600"/>',
  person: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  code: '<path d="M8.500 7.500L4 12l4.500 4.500M15.500 7.500L20 12l-4.500 4.500"/>',
  note: '<path d="M5 4h14v12l-4 4H5z"/><path d="M15 20v-4h4M8.500 9h7M8.500 13h4"/>',
  send: '<path d="M4 12l16-7-6 16-3-6.500z"/>',
  swap: '<path d="M4 8h14l-3.500-3.500M20 16H6l3.500 3.500"/>',
  invoice: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  layers: '<path d="M12 4l8.500 4.500L12 13 3.500 8.500z"/><path d="M3.500 12.500L12 17l8.500-4.500"/>',
  clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>',
  hook: '<path d="M4 7h9a4 4 0 0 1 0 8H8"/><path d="M11 12l-3 3 3 3"/>',
  cloud: '<path d="M7.500 18.500a4.500 4.500 0 0 1-.6-8.960 5.500 5.500 0 0 1 10.600 1.460A3.800 3.800 0 0 1 17 18.500z"/>',
};

export const icon = (name, size = 20) =>
  `<svg class="ic" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;

// Fills every <span data-icon="name"> inside a root element.
export function paintIcons(root = document) {
  root.querySelectorAll("[data-icon]").forEach((el) => {
    if (!el.firstChild) el.innerHTML = icon(el.dataset.icon, Number(el.dataset.size) || 20);
  });
}

// A dimension line with a label, the way a workshop sketch shows a size.
function dim(x1, y1, x2, y2, label, dx = 0, dy = 0) {
  const mx = (x1 + x2) / 2 + dx;
  const my = (y1 + y2) / 2 + dy;
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const nx = (-(y2 - y1) / len) * 5;
  const ny = ((x2 - x1) / len) * 5;
  return `<g class="dim"><path d="M${x1} ${y1}L${x2} ${y2}M${x1 - nx} ${y1 - ny}L${x1 + nx} ${y1 + ny}M${x2 - nx} ${y2 - ny}L${x2 + nx} ${y2 + ny}"/><text x="${mx}" y="${my}" text-anchor="middle">${label}</text></g>`;
}

const ART = {
  table: {
    alt: "Sketch of a table: a top panel on a welded steel frame with four legs. Length, width and height are marked.",
    svg: `
      <path class="floor" d="M40 262h340"/>
      <path class="steel" d="M150 104v92M350 104v92"/>
      <path class="panel" d="M80 130L140 90H360L300 130z"/>
      <path class="panel side" d="M300 130L360 90V101L300 141z"/>
      <path class="panel front" d="M80 130H300V141H80z"/>
      <path class="steel" d="M90 141v99M290 141v99M90 152H290M290 152L350 112"/>
      <g class="screws"><circle cx="118" cy="122" r="2"/><circle cx="178" cy="100" r="2"/><circle cx="262" cy="122" r="2"/><circle cx="322" cy="100" r="2"/></g>
      ${dim(80, 258, 300, 258, "length", 0, 18)}
      ${dim(312, 250, 372, 210, "width", 34, 10)}
      ${dim(58, 130, 58, 240, "height", -6, 4).replace('text-anchor="middle"', 'text-anchor="end"')}`,
  },
  bookcase: {
    alt: "Sketch of a bookcase: two sides, top and bottom, five loose shelves on pins and a thin back panel. Width, depth and height are marked.",
    svg: `
      <path class="floor" d="M60 272h300"/>
      <path class="back" d="M156 36H264V264H156z"/>
      <path class="panel side" d="M270 30L298 14V254L270 270z"/>
      <path class="panel" d="M150 30L178 14H298L270 30z"/>
      <path class="panel front" d="M150 30H270V270H150zM157 37V263H263V37z" fill-rule="evenodd"/>
      <path class="shelf" d="M157 75H263M157 113H263M157 151H263M157 189H263M157 227H263"/>
      <g class="screws"><circle cx="161" cy="78" r="1.600"/><circle cx="259" cy="78" r="1.600"/><circle cx="161" cy="116" r="1.600"/><circle cx="259" cy="116" r="1.600"/><circle cx="161" cy="154" r="1.600"/><circle cx="259" cy="154" r="1.600"/><circle cx="161" cy="192" r="1.600"/><circle cx="259" cy="192" r="1.600"/><circle cx="161" cy="230" r="1.600"/><circle cx="259" cy="230" r="1.600"/></g>
      ${dim(150, 286, 270, 286, "width", 0, 13)}
      ${dim(128, 30, 128, 270, "height", -6, 4).replace('text-anchor="middle"', 'text-anchor="end"')}
      ${dim(282, 44, 310, 28, "depth", 30, 14)}`,
  },
  wall_shelf: {
    alt: "Sketch of a wall shelf: one board on two steel brackets screwed to the wall. Length and depth are marked.",
    svg: `
      <path class="wall" d="M60 40H360V230H60z"/>
      <path class="hatch" d="M60 70l30-30M60 110l70-70M60 150l110-110M60 190l150-150M60 230l190-190M100 230l190-190M140 230l190-190M180 230L360 50M220 230L360 90M260 230L360 130M300 230l60-60M340 230l20-20"/>
      <path class="steel" d="M130 150v50M130 196l34-46M290 150v50M290 196l34-46"/>
      <path class="panel" d="M90 138L122 118H352L320 138z"/>
      <path class="panel side" d="M320 138L352 118V129L320 149z"/>
      <path class="panel front" d="M90 138H320V149H90z"/>
      <g class="screws"><circle cx="130" cy="160" r="1.800"/><circle cx="130" cy="184" r="1.800"/><circle cx="290" cy="160" r="1.800"/><circle cx="290" cy="184" r="1.800"/></g>
      ${dim(90, 250, 320, 250, "length", 0, 17)}
      ${dim(332, 152, 364, 132, "depth", 30, 14)}`,
  },
  by_hand: {
    alt: "Sketch of a reception desk with a curved front and no sizes: an object without a recipe.",
    svg: `
      <path class="floor" d="M40 256h340"/>
      <path class="panel hand" d="M96 118C150 78 270 78 324 118V238C270 206 150 206 96 238z"/>
      <path class="panel hand" d="M96 118C150 78 270 78 324 118L300 106C256 78 164 78 120 106z"/>
      <path class="hand-line" d="M150 99V214M210 91V207M270 99V214"/>
      <g class="q"><circle cx="210" cy="152" r="26"/><text x="210" y="163" text-anchor="middle">?</text></g>`,
  },
};

export function recipeArt(key) {
  const art = ART[key];
  if (!art) return "";
  return `<svg class="sketch" viewBox="0 0 420 300" role="img" aria-label="${art.alt}">${art.svg}</svg>`;
}
