// Size advisor shared by the storefront and the assistant edge function.
// Pure functions, no imports, so it runs in the browser and in Deno.
//
// Idea: estimate body measurements (or use the ones the customer typed), place them
// on the brand's body-size table, then read that position differently per style:
// fitted tops follow the bust, coats must close over bust and hips, skirts follow the
// waist, oversized pieces forgive a size, and length is checked against height.

export const SIZE_ORDER = ['S', 'M', 'L', 'XL'];

// Body measurements (cm) each size is cut for. Edit to match the real pattern sheets.
export const BODY_CHART = {
  S: { bust: [82, 88], waist: [64, 70], hips: [88, 94] },
  M: { bust: [88, 94], waist: [70, 76], hips: [94, 100] },
  L: { bust: [94, 102], waist: [76, 84], hips: [100, 108] },
  XL: { bust: [102, 110], waist: [84, 92], hips: [108, 116] },
};

// Finished garment length (cm) per fit family, used for length notes.
export const GARMENT_LENGTH = {
  oversized: { top: 68, dress: 140 },
  relaxed: { coat: 118, dress: 140, abaya: 142, kimono: 120 },
  fitted: { top: 64 },
  skirt: { skirt: 98 },
  pants: { inseam: 78 },
};

// Rough estimates from height and weight when the customer has no tape measure.
export function estimateBody({ height, weight, shape = 'balanced' }) {
  const bmi = weight / Math.pow(height / 100, 2);
  const m = { bust: 40 + 2.3 * bmi, waist: 20 + 2.3 * bmi, hips: 46 + 2.2 * bmi };
  if (shape === 'pear') { m.hips += 4; m.bust -= 2; }
  if (shape === 'top') { m.bust += 4; m.hips -= 2; }
  if (shape === 'straight') { m.waist += 3; }
  return { ...m, bmi };
}

// Continuous position on the size scale: 0 = middle of S ... 3 = middle of XL.
function position(value, dim) {
  const mids = SIZE_ORDER.map((s) => (BODY_CHART[s][dim][0] + BODY_CHART[s][dim][1]) / 2);
  if (value <= mids[0]) return (value - mids[0]) / (mids[1] - mids[0]);
  for (let i = 0; i < mids.length - 1; i++) {
    if (value <= mids[i + 1]) return i + (value - mids[i]) / (mids[i + 1] - mids[i]);
  }
  const last = mids.length - 1;
  return last + (value - mids[last]) / (mids[last] - mids[last - 1]);
}

const PREF_SHIFT = { snug: -0.35, regular: 0, loose: 0.35 };

/**
 * @param {object} product  {fit, sizes, fit_bias?, category?}
 * @param {object} body     {height, weight, bust?, waist?, hips?, shape?, pref?, usual?}
 * @returns {{size, alt, confidence, measured, est, reasons: string[], notes: string[]}}
 *          reasons/notes are message keys + params for the UI to translate.
 */
export function recommendSize(product, body) {
  const sizes = product.sizes || [];
  if (product.fit === 'onesize' || sizes.length <= 1) {
    return { size: sizes[0] || 'OS', alt: null, confidence: 1, measured: false, est: null, reasons: [{ k: 'onesize' }], notes: [] };
  }
  const h = Number(body.height), w = Number(body.weight);
  if (!(h >= 130 && h <= 210) || !(w >= 35 && w <= 180)) throw new Error('BODY_INVALID');

  const est = estimateBody({ height: h, weight: w, shape: body.shape });
  const measured = !!(body.bust || body.waist || body.hips);
  const m = { bust: +body.bust || est.bust, waist: +body.waist || est.waist, hips: +body.hips || est.hips };
  const pos = { bust: position(m.bust, 'bust'), waist: position(m.waist, 'waist'), hips: position(m.hips, 'hips') };

  const reasons = [];
  const notes = [];
  let p;
  switch (product.fit) {
    case 'fitted':
      p = pos.bust; reasons.push({ k: 'by_bust' }); break;
    case 'oversized':
      // generous ease: half a size of forgiveness, petite frames can go down
      p = Math.max(pos.bust, pos.hips * 0.8) - 0.4;
      if (h < 158) p -= 0.25;
      reasons.push({ k: 'oversized' }); break;
    case 'relaxed':
      p = Math.max(pos.bust, pos.hips) - 0.15; reasons.push({ k: 'by_bust_hips' }); break;
    case 'skirt':
      p = Math.max(pos.waist, pos.hips - 0.6); reasons.push({ k: 'by_waist' }); break;
    case 'pants':
      p = Math.max(pos.waist, pos.hips); reasons.push({ k: 'by_waist_hips' }); break;
    default:
      p = pos.bust;
  }
  p += PREF_SHIFT[body.pref] ?? 0;
  p += Number(product.fit_bias || 0); // learned from "runs small / large" feedback
  if (body.usual && SIZE_ORDER.includes(body.usual)) {
    p = p * 0.75 + SIZE_ORDER.indexOf(body.usual) * 0.25; reasons.push({ k: 'usual', v: body.usual });
  }
  if (body.pref === 'loose') reasons.push({ k: 'pref_loose' });
  if (body.pref === 'snug') reasons.push({ k: 'pref_snug' });

  // map the continuous position onto the sizes this product is sold in (S..XL or S/M, L/XL)
  const grouped = sizes.some((s) => s.includes('/'));
  let idx = Math.round(p);
  const clamped = Math.max(0, Math.min(3, idx));
  if (p > 3.6) notes.push({ k: 'above_range' });
  if (p < -0.6) notes.push({ k: 'below_range' });
  const frac = p - Math.floor(p);
  const between = frac > 0.35 && frac < 0.65 && p > 0 && p < 3;
  let size, alt = null;
  if (grouped) {
    size = clamped <= 1 ? sizes[0] : sizes[1];
    if (Math.abs(p - 1.5) < 0.2) alt = clamped <= 1 ? sizes[1] : sizes[0];
  } else {
    size = SIZE_ORDER[clamped];
    if (between) {
      const lo = Math.floor(p);
      alt = SIZE_ORDER[Math.max(0, Math.min(3, clamped === lo ? lo + 1 : lo))];
      if (alt === size) alt = null;
    }
  }
  if (alt) notes.push({ k: 'between', v: alt });

  // length checks against height
  if (product.fit === 'skirt') {
    if (h < 155) notes.push({ k: 'skirt_long' });
    else if (h > 175) notes.push({ k: 'skirt_short' });
  }
  if (['relaxed', 'oversized'].includes(product.fit) && product.category === 'dresses') {
    if (h < 155) notes.push({ k: 'dress_long' });
    if (h > 176) notes.push({ k: 'dress_short' });
  }
  if (product.fit === 'pants' && h > 175) notes.push({ k: 'pants_short' });
  if (!measured) notes.push({ k: 'estimated' });

  const distance = Math.abs(p - Math.round(p));
  const confidence = Math.max(0.35, Math.min(0.95, (measured ? 0.95 : 0.8) - distance * 0.6 - (notes.some((n) => /range/.test(n.k)) ? 0.25 : 0)));
  return { size, alt, confidence: Math.round(confidence * 100) / 100, measured, est: { bust: Math.round(m.bust), waist: Math.round(m.waist), hips: Math.round(m.hips) }, reasons, notes };
}
