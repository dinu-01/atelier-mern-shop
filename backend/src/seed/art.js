/**
 * Original sample artwork, drawn as vectors and rasterised locally, so the demo needs no
 * third-party image URLs and each colour option really shows that colour.
 * These are illustrations: replace them with your own photography from the admin panel.
 */
import sharp from 'sharp';

const mix = (hex, other, t) => {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = p(hex); const b = p(other);
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
};
const isDark = (hex) => [1, 3, 5].reduce((n, i, k) => n + parseInt(hex.slice(i, i + 2), 16) * [0.299, 0.587, 0.114][k], 0) < 110;

/** Returns SVG markup for a garment centred in a 600x760 box. */
export function garment(type, hex, back = false) {
  const line = isDark(hex) ? mix(hex, '#ffffff', 0.28) : mix(hex, '#000000', 0.3);
  const shade = mix(hex, '#000000', 0.16);
  const body = (d, fill = 'url(#cloth)') => `<path d="${d}" fill="${fill}" stroke="${line}" stroke-width="2.2" stroke-linejoin="round"/>`;
  const seam = (d, dash = '') => `<path d="${d}" fill="none" stroke="${line}" stroke-width="1.8" stroke-linecap="round" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`;
  const fold = (d) => `<path d="${d}" fill="none" stroke="#000" stroke-opacity=".10" stroke-width="11" stroke-linecap="round"/>`;
  const button = (x, y) => `<circle cx="${x}" cy="${y}" r="6" fill="${mix(hex, isDark(hex) ? '#ffffff' : '#000000', 0.22)}" stroke="${line}"/>`;
  const label = back ? `<rect x="284" y="112" width="32" height="20" rx="2" fill="#f8f6f2" stroke="#b9975b"/>` : '';
  const sleeveShort = 'M205 105 L95 165 L60 290 L148 320 L178 240 Z M395 105 L505 165 L540 290 L452 320 L422 240 Z';
  const sleeveLong = 'M205 105 L110 160 L52 560 L122 575 L182 270 Z M395 105 L490 160 L548 560 L478 575 L418 270 Z';
  const torso = 'M205 105 Q300 80 395 105 L432 190 L420 640 Q300 662 180 640 L168 190 Z';
  const hem = seam('M184 620 Q300 640 416 620', '5 5');
  const neck = (deep = 58) => (back
    ? `<path d="M242 98 Q300 122 358 98" fill="none" stroke="${line}" stroke-width="12"/>`
    : `<path d="M238 98 Q300 ${98 + deep} 362 98 Q300 82 238 98 Z" fill="${shade}" stroke="${line}" stroke-width="8"/>`);
  const collar = () => (back ? seam('M230 100 Q300 130 370 100') + body('M240 82 Q300 68 360 82 L368 112 Q300 132 232 112 Z')
    : body('M238 92 L300 138 L262 172 L212 114 Z') + body('M362 92 L300 138 L338 172 L388 114 Z'));
  const folds = fold('M205 330 Q235 430 212 560') + fold('M398 300 Q370 420 392 575');
  const yoke = back ? seam('M180 188 Q300 214 420 188') : '';

  const parts = {
    tee: () => body(sleeveShort) + body(torso) + neck() + folds + hem + yoke + label + seam('M70 272 L156 300') + seam('M530 272 L444 300'),
    polo: () => body(sleeveShort) + body(torso) + neck(34) + collar() + folds + hem + yoke + label + (back ? '' : seam('M286 132 L286 262 M314 132 L314 262') + button(300, 170) + button(300, 215) + button(300, 250)),
    shirt: () => body(sleeveLong) + body(torso) + collar() + folds + yoke + label + seam('M58 522 L129 537') + seam('M542 522 L471 537') + (back ? seam('M300 205 L300 640') : seam('M300 138 L300 650') + [200, 285, 370, 455, 540].map((y) => button(314, y)).join('') + seam('M208 235 L268 235 L268 305 L238 318 L208 305 Z')),
    blouse: () => body('M205 108 Q110 150 82 380 Q90 440 130 452 L190 270 Z M395 108 Q490 150 518 380 Q510 440 470 452 L410 270 Z') + body('M205 105 Q300 82 395 105 L420 200 Q385 360 440 600 Q300 650 160 600 Q215 360 180 200 Z') + neck(110) + folds + seam('M215 360 Q300 384 385 360') + label,
    hoodie: () => body(back ? 'M205 115 Q190 30 300 26 Q410 30 395 115 Q300 200 205 115 Z' : 'M200 130 Q180 24 300 22 Q420 24 400 130 Q300 190 200 130 Z') + body(sleeveLong) + body(torso) + (back ? body('M215 110 Q300 70 385 110 Q365 215 300 228 Q235 215 215 110 Z') : `<ellipse cx="300" cy="106" rx="62" ry="45" fill="${shade}" stroke="${line}" stroke-width="7"/>` + seam('M278 140 L272 250 M322 140 L328 250') + seam('M225 450 L375 450 L408 575 L192 575 Z')) + folds + seam('M180 605 Q300 625 420 605') + seam('M58 525 L130 540') + seam('M542 525 L470 540'),
    jacket: () => body(sleeveLong) + body('M205 105 Q300 80 395 105 L432 190 L426 630 L174 630 L168 190 Z') + (back ? body('M236 92 Q300 72 364 92 L360 118 Q300 134 240 118 Z') + seam('M176 215 Q300 245 424 215') + seam('M300 232 L300 630') : body('M240 90 L300 250 L228 232 L196 150 Z', shade) + body('M360 90 L300 250 L372 232 L404 150 Z', shade) + seam('M300 250 L300 630') + [330, 420, 510].map((y) => button(318, y)).join('') + seam('M196 470 L262 462 M404 470 L338 462')) + folds + seam('M58 525 L130 540') + seam('M542 525 L470 540'),
    dress: () => body('M222 96 Q300 76 378 96 L404 160 L380 200 L372 300 Q430 500 482 686 Q300 732 118 686 Q170 500 228 300 L220 200 L196 160 Z') + neck(70) + seam('M228 302 Q300 320 372 302') + fold('M262 340 Q238 520 205 660') + fold('M338 340 Q362 520 395 660') + fold('M300 350 L300 690') + (back ? seam('M300 112 L300 300', '4 4') + label : ''),
    skirt: () => body('M215 170 L385 170 L478 640 Q300 690 122 640 Z') + body('M212 138 L388 138 L388 178 L212 178 Z') + fold('M262 200 L215 640') + fold('M338 200 L385 640') + fold('M300 200 L300 655') + (back ? seam('M300 178 L300 330') + button(300, 158) : seam('M230 178 Q262 215 300 178')),
    jeans: () => bottoms(690, true), trousers: () => bottoms(690, false), shorts: () => bottoms(420, false),
    romper: () => body('M215 150 L105 210 L125 290 L195 260 Z M385 150 L495 210 L475 290 L405 260 Z') + body('M215 150 Q300 120 385 150 L420 330 L412 470 L440 580 L352 610 L300 500 L248 610 L160 580 L188 470 L180 330 Z') + `<path d="M255 142 Q300 190 345 142" fill="${shade}" stroke="${line}" stroke-width="7"/>` + (back ? seam('M300 170 L300 480') : [215, 265, 315].map((y) => button(300, y)).join('')) + seam('M190 430 Q300 450 410 430'),
    set: () => `<g transform="translate(75 -5) scale(.75)">${body(sleeveShort)}${body(torso)}${neck()}${hem}</g><g transform="translate(120 400) scale(.6)">${bottoms(420, false)}</g>`,
  };
  function bottoms(length, denim) {
    const waist = 'M190 130 L410 130 L416 178 L184 178 Z';
    const legs = `M184 178 L416 178 L${length > 500 ? 432 : 450} ${length} L320 ${length} L300 330 L280 ${length} L${length > 500 ? 168 : 150} ${length} Z`;
    const pockets = back ? seam('M210 225 L272 225 L268 290 L241 306 L214 290 Z M328 225 L390 225 L386 290 L359 306 L332 290 Z') + seam('M188 200 L300 222 L412 200')
      : seam('M190 185 Q208 250 260 240 M410 185 Q392 250 340 240') + seam('M300 178 L300 300 M300 300 Q322 290 322 262') + button(300, 154);
    return body(legs) + body(waist) + pockets + [212, 262, 338, 388].map((x) => seam(`M${x} 130 L${x} 178`)).join('')
      + fold(`M235 340 L225 ${length - 45}`) + fold(`M365 340 L375 ${length - 45}`) + (denim ? seam(`M192 190 L${length > 500 ? 178 : 162} ${length - 14} M408 190 L${length > 500 ? 422 : 438} ${length - 14}`, '6 5') : '') + seam(`M${length > 500 ? 172 : 155} ${length - 18} L282 ${length - 18} M318 ${length - 18} L${length > 500 ? 428 : 445} ${length - 18}`, '5 5');
  }
  const defs = `<defs><linearGradient id="cloth" x1="0" y1="0" x2="1" y2="0" gradientUnits="objectBoundingBox"><stop offset="0" stop-color="${mix(hex, '#000000', 0.12)}"/><stop offset=".28" stop-color="${hex}"/><stop offset=".55" stop-color="${mix(hex, '#ffffff', 0.09)}"/><stop offset=".8" stop-color="${hex}"/><stop offset="1" stop-color="${mix(hex, '#000000', 0.14)}"/></linearGradient></defs>`;
  return defs + (parts[type] || parts.tee)();
}

const svg = (w, h, inner) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inner}</svg>`);
const render = (buf) => sharp(buf).webp({ quality: 86 }).toBuffer();
const backdrop = (w, h, a, b) => `<defs><radialGradient id="bg" cx=".5" cy=".38" r=".85"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient></defs><rect width="${w}" height="${h}" fill="url(#bg)"/>`;
const shadow = (cx, cy, rx) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${rx * 0.07}" fill="#000" opacity=".09"/>`;

export function productImage(type, hex, view) {
  const back = view === 'back';
  const art = garment(type, hex, back);
  if (view === 'detail') return render(svg(900, 1125, `${backdrop(900, 1125, '#f6f3ee', '#e6e0d6')}<g transform="translate(-420 -40) scale(2.9)">${art}</g>`));
  return render(svg(900, 1125, `${backdrop(900, 1125, back ? '#f1ede6' : '#f8f6f2', back ? '#ddd5c8' : '#e7e1d7')}${shadow(450, 1045, 260)}<g transform="translate(60 80) scale(1.3)">${art}</g>`));
}

/** items: [type, hex, x, y, scale, rotate] */
export function composition(w, h, { from, to, arch, items }) {
  const shapes = arch ? `<path d="M${arch[0]} ${h} L${arch[0]} ${arch[1] + arch[2] / 2} A${arch[2] / 2} ${arch[2] / 2} 0 0 1 ${arch[0] + arch[2]} ${arch[1] + arch[2] / 2} L${arch[0] + arch[2]} ${h} Z" fill="${arch[3]}"/>` : '';
  const floor = `<rect y="${h * 0.86}" width="${w}" height="${h * 0.14}" fill="#000" opacity=".05"/>`;
  const clothes = items.map(([type, hex, x, y, s, r = 0], i) => {
    const art = garment(type, hex).replaceAll('cloth', `cloth${i}`);
    return `${shadow(x + 300 * s, y + 710 * s, 230 * s)}<g transform="translate(${x} ${y}) scale(${s}) rotate(${r} 300 380)">${art}</g>`;
  }).join('');
  return render(svg(w, h, `${backdrop(w, h, from, to)}${shapes}${floor}${clothes}`));
}

export function logoMark() {
  return sharp(svg(256, 256, '<rect width="256" height="256" rx="56" fill="#171717"/><path d="M128 52 L196 204 L172 204 L157 168 L99 168 L84 204 L60 204 Z M108 147 L148 147 L128 98 Z" fill="#B9975B"/>')).png().toBuffer();
}
