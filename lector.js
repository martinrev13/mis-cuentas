/* Lector de QR en segundo plano. 1) lector normal a varias escalas  2) reconstrucción de la cuadrícula para QR mal impresos */
'use strict';
let Z;
const listo = () => Z || (importScripts('zxing.js'), ZXingWASM.prepareZXingModule({ overrides: { locateFile: p => p.endsWith('.wasm') ? new URL('zxing.wasm', self.location.href).href : p } }), Z = ZXingWASM);
const OPC = { formats: ['QRCode'], tryHarder: true, maxNumberOfSymbols: 1 };
const AL = { 14: [6,26,46,66], 15: [6,26,48,70], 16: [6,26,50,74], 17: [6,30,54,78], 18: [6,30,56,82], 19: [6,30,58,86], 20: [6,34,62,90], 21: [6,28,50,72,94], 22: [6,26,50,74,98], 23: [6,30,54,78,102], 24: [6,28,54,80,106], 25: [6,32,58,84,110], 26: [6,30,58,86,114], 27: [6,34,62,90,118], 28: [6,26,50,74,98,122], 29: [6,30,54,78,102,126], 30: [6,26,52,78,104,130] };
const cuadros = (n, f) => { const a = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) a[y * n + x] = f(Math.max(Math.abs(x - (n >> 1)), Math.abs(y - (n >> 1)))); return { n, a, m: a.reduce((s, v) => s + v, 0) / a.length }; };
const FIN = cuadros(9, d => d <= 1 || d === 3 ? 0 : 1), ALI = cuadros(5, d => d === 1 ? 1 : 0);

function gris(im) { const { width: w, height: h, data: d } = im, a = new Float32Array(w * h); for (let i = 0; i < a.length; i++) a[i] = d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114; return { w, h, a }; }
function difumina(g, r) { // media móvil en dos pasadas
  const { w, h } = g; let s = g.a;
  for (let p = 0; p < 2; p++) {
    const t = new Float32Array(w * h), o = new Float32Array(w * h);
    for (let y = 0; y < h; y++) { let c = 0, n = 0; for (let x = -r; x < w; x++) { if (x + r < w) { c += s[y * w + x + r]; n++; } if (x - r - 1 >= 0) { c -= s[y * w + x - r - 1]; n--; } if (x >= 0) t[y * w + x] = c / n; } }
    for (let x = 0; x < w; x++) { let c = 0, n = 0; for (let y = -r; y < h; y++) { if (y + r < h) { c += t[(y + r) * w + x]; n++; } if (y - r - 1 >= 0) { c -= t[(y - r - 1) * w + x]; n--; } if (y >= 0) o[y * w + x] = c / n; } }
    s = o;
  }
  return { w, h, a: s };
}
function escala(g, k) { const w = Math.round(g.w * k), h = Math.round(g.h * k), a = new Float32Array(w * h); const s = k < 1 ? difumina(g, Math.max(1, Math.round(.5 / k))) : g; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = en(s, (x + .5) / k - .5, (y + .5) / k - .5); return { w, h, a }; }
function en(g, x, y) { if (x < 0) x = 0; if (y < 0) y = 0; if (x > g.w - 1.001) x = g.w - 1.001; if (y > g.h - 1.001) y = g.h - 1.001; const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * g.w + i, a = g.a; return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + g.w] * (1 - u) + a[k + g.w + 1] * u) * v; }

function cub(g, x, y) { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, p = t => [((-.5 * t + 1) * t - .5) * t, (1.5 * t - 2.5) * t * t + 1, ((-1.5 * t + 2) * t + .5) * t, (.5 * t - .5) * t * t], a = p(u), b = p(v); let s = 0; for (let m = 0; m < 4; m++) { const Y = Math.min(g.h - 1, Math.max(0, j + m - 1)) * g.w; let r = 0; for (let k = 0; k < 4; k++) r += a[k] * g.a[Y + Math.min(g.w - 1, Math.max(0, i + k - 1))]; s += r * b[m]; } return s; }

/* zona con textura de QR: devuelve las 4 esquinas aproximadas */
function ubica(g) {
  const B = 8, w = g.w / B | 0, h = g.h / B | 0, e = new Float32Array(w * h), L = difumina(g, 24);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let gx = 0, gy = 0; for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { const k = (y * B + j) * g.w + x * B + i; if (x * B + i + 1 < g.w) gx += Math.abs(g.a[k + 1] - g.a[k]); if (y * B + j + 1 < g.h) gy += Math.abs(g.a[k + g.w] - g.a[k]); } e[y * w + x] = Math.min(gx, gy) / 64 / (L.a[(y * B + 4) * g.w + x * B + 4] + 20); }
  const o = [...e].sort((a, b) => b - a), res = [];
  for (const q of [.04, .08, .14, .22]) {
    const u = o[Math.floor(o.length * q)] * .55, m = new Uint8Array(w * h); for (let i = 0; i < m.length; i++) m[i] = e[i] > u ? 1 : 0;
    // cierre y apertura 3x3 para quitar renglones de texto
    const mor = (s, v) => { const t = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let c = 0, n = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (y + j >= 0 && y + j < h && x + i >= 0 && x + i < w) { n++; c += s[(y + j) * w + x + i]; } t[y * w + x] = v ? (c > 0 ? 1 : 0) : (c === n ? 1 : 0); } return t; };
    let c = mor(mor(m, 1), 0); c = mor(mor(mor(mor(c, 0), 0), 1), 1);
    const vis = new Uint8Array(w * h);
    for (let i = 0; i < c.length; i++) if (c[i] && !vis[i]) {
      const p = [i], z = []; vis[i] = 1; while (p.length) { const k = p.pop(); z.push(k); const x = k % w, y = k / w | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b, K = Y * w + X; if (X >= 0 && X < w && Y >= 0 && Y < h && c[K] && !vis[K]) { vis[K] = 1; p.push(K); } } }
      if (z.length < 80) continue;
      const ex = f => { let b = -1e9, r; for (const k of z) { const v = f(k % w, k / w | 0); if (v > b) { b = v; r = k; } } return [r % w, r / w | 0]; };
      const a = ex((x, y) => -x - y), b = ex((x, y) => x - y), d = ex((x, y) => x + y), f = ex((x, y) => y - x);
      const la = [[a, b], [b, d], [d, f], [f, a]].map(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1])), mi = Math.min(...la), ma = Math.max(...la);
      if (mi < 9 || ma / mi > 1.7) continue;
      const ar = Math.abs((d[0] - a[0]) * (f[1] - b[1]) - (d[1] - a[1]) * (f[0] - b[0])) / 2, ll = z.length / Math.max(ar, 1);
      if (ll < .55) continue;
      res.push({ q: [[a[0], a[1]], [b[0] + 1, b[1]], [d[0] + 1, d[1] + 1], [f[0], f[1] + 1]].map(p => [p[0] * B, p[1] * B]), v: ar * Math.min(1, ll) * (mi / ma) });
    }
  }
  return res.sort((a, b) => b.v - a.v).slice(0, 3).map(r => r.q);
}
function homografia(P, Q) { // P -> Q, 4 puntos
  const A = []; for (let i = 0; i < 4; i++) { const [x, y] = P[i], [u, v] = Q[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); }
  return [...resuelve(A.map(f => f.slice(0, 8)), A.map(f => [f[8]])).map(f => f[0]), 1];
}
function resuelve(A, B) { const n = A.length, M = A.map((f, i) => [...f, ...B[i]]), m = M[0].length; for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]]; const d = M[c][c] || 1e-12; for (let k = c; k < m; k++) M[c][k] /= d; for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; if (f) for (let k = c; k < m; k++) M[r][k] -= f * M[c][k]; } } return M.map(f => f.slice(n)); }
function parecido(g, cx, cy, s, P) { const n = P.n, o = (n - 1) / 2; let a = 0, b = 0, c = 0; const v = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const t = en(g, cx + (x - o) * s, cy + (y - o) * s); v[y * n + x] = t; a += t; } a /= n * n; let pp = 0; for (let i = 0; i < v.length; i++) { const d = v[i] - a, q = P.a[i] - P.m; b += d * q; c += d * d; pp += q * q; } return b / Math.sqrt(c * pp + 1e-6); }
function busca(g, cx, cy, s, P, R, paso) { let m = [-9, cx, cy]; for (let y = -R; y <= R; y += paso) for (let x = -R; x <= R; x += paso) { const v = parecido(g, cx + x, cy + y, s, P); if (v > m[0]) m = [v, cx + x, cy + y]; } if (paso > .3) { const [, a, b] = m; for (let y = -paso; y <= paso; y += paso / 4) for (let x = -paso; x <= paso; x += paso / 4) { const v = parecido(g, a + x, b + y, s, P); if (v > m[0]) m = [v, a + x, b + y]; } } return m; }

function orienta(g, q) { // la esquina sin cuadro grande es la de abajo a la derecha
  const lado = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]); let m = [-9, 2];
  for (let N = 73; N <= 137; N += 4) { const s = lado / N, k = 3.5 / N, c = q.map((p, i) => { const a = q[(i + 1) % 4], b = q[(i + 3) % 4]; return busca(g, p[0] + (a[0] - p[0]) * k + (b[0] - p[0]) * k, p[1] + (a[1] - p[1]) * k + (b[1] - p[1]) * k, s, FIN, 7, 1.2)[0]; }), i = c.indexOf(Math.min(...c)), t = c.reduce((a, b) => a + b, 0) - 2 * c[i]; if (t > m[0]) m = [t, i]; }
  return (m[1] + 2) % 4;
}
async function reconstruye(g, esq, hasta) {
  // endereza a un cuadrado de 5 px por módulo aprox.
  const T = 960, mg = 60, H = homografia([[mg, mg], [T - mg, mg], [T - mg, T - mg], [mg, T - mg]], esq);
  // luz pareja y bordes marcados antes de enderezar
  const lado = Math.hypot(esq[1][0] - esq[0][0], esq[1][1] - esq[0][1]), L = difumina(g, Math.max(6, Math.round(lado / 26))), g1 = { w: g.w, h: g.h, a: g.a.map((v, i) => v / (L.a[i] + 1)) }, s1 = difumina(g1, Math.max(1, Math.round(lado / 420))), g2 = { w: g.w, h: g.h, a: g1.a.map((v, i) => v * 2.2 - s1.a[i] * 1.2) };
  const plano = f => { const o = { w: T, h: T, a: new Float32Array(T * T) }; for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const d = H[6] * x + H[7] * y + 1; o.a[y * T + x] = cub(f, (H[0] * x + H[1] * y + H[2]) / d, (H[3] * x + H[4] * y + H[5]) / d); } return o; };
  const n = plano(g1), nn = plano(g2), W = T - 2 * mg, cand = [];
  for (const v in AL) {
    const N = 17 + 4 * v, s = W / N, R = 21, f = (x, y) => busca(n, x, y, s, FIN, R, 2.4);
    const tl = f(mg + 3.5 * s, mg + 3.5 * s), tr = f(T - mg - 3.5 * s, mg + 3.5 * s), bl = f(mg + 3.5 * s, T - mg - 3.5 * s);
    cand.push({ v: +v, N, tl, tr, bl, p: tl[0] + tr[0] + bl[0] });
  }
  cand.sort((a, b) => b.p - a.p);
  for (const c of cand.slice(0, 9)) { // alineación con cada versión posible
    const { N, tl, tr, bl } = c, d = N - 7, ux = [(tr[1] - tl[1]) / d, (tr[2] - tl[2]) / d], uy = [(bl[1] - tl[1]) / d, (bl[2] - tl[2]) / d], s = (Math.hypot(...ux) + Math.hypot(...uy)) / 2, al = AL[c.v], u = al[al.length - 1];
    c.pts = [[3, 3, ...tl], [3, N - 4, ...tr], [N - 4, 3, ...bl]]; let t = 0, k = 0;
    for (const i of al) for (const j of al) { if ((i === 6 && (j === 6 || j === u)) || (j === 6 && i === u)) continue; const q = busca(n, tl[1] + (j - 3) * ux[0] + (i - 3) * uy[0], tl[2] + (j - 3) * ux[1] + (i - 3) * uy[1], s, ALI, s * 1.9, 1.3); c.pts.push([i, j, ...q]); t += q[0]; k++; }
    c.a = t / k;
  }
  const mej = cand.slice(0, 9).sort((a, b) => b.a - a.a).slice(0, 5), prueba = [];
  for (const c of mej) {
    const { N } = c, K = c.pts.filter((p, i) => i < 3 ? p[2] > .5 : p[2] > .62); if (K.length < 6) continue;
    const m = K.length, U = (a, b) => { const q = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2; return q ? q * Math.log(q) : 0; };
    const P = K.map(p => [p[0] / N, p[1] / N]), A = [], B = [];
    for (let i = 0; i < m; i++) { A.push([...P.map((q, j) => U(P[i], q) + (i === j ? 1e-4 : 0)), 1, ...P[i]]); B.push([K[i][3], K[i][4]]); }
    for (let k = 0; k < 3; k++) { A.push([...P.map(p => k ? p[k - 1] : 1), 0, 0, 0]); B.push([0, 0]); }
    const w = resuelve(A, B), pos = new Float32Array(N * N * 2);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const p = [y / N, x / N]; let a = w[m][0] + w[m + 1][0] * p[0] + w[m + 2][0] * p[1], b = w[m][1] + w[m + 1][1] * p[0] + w[m + 2][1] * p[1]; for (let i = 0; i < m; i++) { const q = U(p, P[i]); a += w[i][0] * q; b += w[i][1] * q; } pos[(y * N + x) * 2] = a; pos[(y * N + x) * 2 + 1] = b; }
    // la línea de temporización dice si la versión es correcta
    const val = (x, y) => en(n, pos[(y * N + x) * 2], pos[(y * N + x) * 2 + 1]); let t = 0; for (let k = 8; k < N - 8; k++) t += (k % 2 ? 1 : -1) * (val(k, 6) + val(6, k)); let vr = 0; for (let k = 9; k < N - 9; k++) vr += Math.abs(val(k, 6) - val(k + 1, 6)) + Math.abs(val(6, k) - val(6, k + 1));
    prueba.push({ ...c, pos, t: t / (vr + 1e-6) });
  }
  prueba.sort((a, b) => b.t - a.t);
  const difN = (a, N, r) => difumina({ w: N, h: N, a }, r).a;
  for (const c of prueba.slice(0, 3)) {
    const { N, pos, v } = c, al = AL[v], u = al[al.length - 1], fijo = new Int8Array(N * N).fill(-1);
    const pon = (r0, c0, P) => { const o = P.n >> 1; for (let y = 0; y < P.n; y++) for (let x = 0; x < P.n; x++) { const Y = r0 - o + y, X = c0 - o + x; if (Y >= 0 && Y < N && X >= 0 && X < N) fijo[Y * N + X] = P.a[y * P.n + x]; } };
    for (let k = 8; k < N - 8; k++) fijo[6 * N + k] = fijo[k * N + 6] = k % 2;
    for (const i of al) for (const j of al) if (!((i === 6 && (j === 6 || j === u)) || (j === 6 && i === u))) pon(i, j, ALI);
    pon(3, 3, FIN); pon(3, N - 4, FIN); pon(N - 4, 3, FIN);
    // prueba desplazamientos, contraste y umbral; empieza por los que mejor respetan los patrones fijos del QR
    const comb = [], paso = T / 640 * .45;
    for (const f of [n, nn]) for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
      const S = new Float32Array(N * N); for (let i = 0; i < S.length; i++) S[i] = en(f, pos[i * 2] + a * paso, pos[i * 2 + 1] + b * paso);
      const m1 = difN(S, N, 1), S2 = S.map((v, i) => v * 1.8 - m1[i] * .8);
      for (const M of [S, S2]) for (const rr of [2, 4, 7, 11]) { const me = difN(M, N, rr); for (let of = -.12; of <= .121; of += .03) { let ok = 0, tt = 0; for (let i = 0; i < M.length; i++) if (fijo[i] >= 0) { tt++; if ((M[i] > me[i] + of ? 1 : 0) === fijo[i]) ok++; } comb.push([ok / tt, M, me, of]); } }
    }
    comb.sort((a, b) => b[0] - a[0]);
    const e = 4, q = 4, D = (N + 2 * q) * e;
    const intenta = async bit => { const im = new ImageData(D, D); im.data.fill(255); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!bit(y * N + x)) for (let a = 0; a < e; a++) for (let b = 0; b < e; b++) { const o = (((y + q) * e + a) * D + (x + q) * e + b) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = 0; } const r = await Z.readBarcodes(im, OPC); return r[0] && r[0].text; };
    const voto = new Float32Array(N * N);
    for (let k = 0; k < Math.min(140, comb.length); k++) {
      const [ok, M, me, of] = comb[k]; if (ok < .8 || Date.now() > hasta) break;
      for (let i = 0; i < voto.length; i++) voto[i] += M[i] > me[i] + of ? 1 : -1;
      let t = await intenta(i => fijo[i] >= 0 ? fijo[i] : M[i] > me[i] + of); if (t) return t;
      if (k % 5 === 4) { t = await intenta(i => fijo[i] >= 0 ? fijo[i] : voto[i] > 0); if (t) return t; } // mayoría entre los mejores
    }
  }
  return null;
}
/* nitidez: cuánto contraste fino hay en la zona con más textura (0 = borrosa) */
function nitidez(g) { const B = 32, v = []; for (let y = B; y < g.h - 2 * B; y += B) for (let x = B; x < g.w - 2 * B; x += B) { let l = 0, c = 0, m = 0; for (let j = 0; j < B; j += 2) for (let i = 0; i < B; i += 2) { const k = (y + j) * g.w + x + i, a = g.a; l += Math.abs(4 * a[k] - a[k - 1] - a[k + 1] - a[k - g.w] - a[k + g.w]); c += Math.abs(a[k] - a[k + 4]) + Math.abs(a[k] - a[k + 4 * g.w]); m += a[k]; } if (c / 256 > 10) v.push(l / (c + 1)); } if (v.length < 4) return 1; v.sort((a, b) => b - a); return v[v.length >> 2]; }

async function lee({ im, modo, esq }) {
  listo(); const t0 = Date.now(), g = gris(im), M = Math.max(g.w, g.h);
  if (modo === 'barra') { const b = await Z.readBarcodes(im, { formats: ['EAN-13', 'EAN-8', 'UPC-A', 'UPC-E', 'DataMatrix', 'QRCode'], tryHarder: true, maxNumberOfSymbols: 1 }); return b[0] && b[0].text ? { texto: b[0].text, f: b[0].format } : {}; }
  const r = await Z.readBarcodes(im, { ...OPC, returnErrors: modo === 'vivo' });
  if (r[0] && r[0].isValid !== false && r[0].text) return { texto: r[0].text, via: 'normal' };
  const visto = !!r[0], pos = []; // si lo encuentra pero no lo descifra, dice dónde está
  const anota = (b, k) => { const q = b && !b.text && b.position; if (q && q.topLeft) { const z = [q.topLeft, q.topRight, q.bottomRight, q.bottomLeft].map(p => [p.x / k, p.y / k]), L = [0, 1, 2, 3].map(i => Math.hypot(z[i][0] - z[(i + 1) % 4][0], z[i][1] - z[(i + 1) % 4][1])); if (Math.min(...L) > 80 && Math.max(...L) / Math.min(...L) < 1.6) pos.push(z); } }; 
  if (modo === 'vivo') { if (visto) return { visto, nitidez: nitidez(g) }; return { visto: false }; }
  const rgba = q => { const o = new ImageData(q.w, q.h); for (let i = 0; i < q.a.length; i++) { o.data[i * 4] = o.data[i * 4 + 1] = o.data[i * 4 + 2] = q.a[i]; o.data[i * 4 + 3] = 255; } return o; };
  for (const t of [2400, 1600, 1100, 3200]) { const k = t / M; if (Math.abs(k - 1) < .1 || k > 2.2) continue; const e = rgba(escala(g, k)), x = await Z.readBarcodes(e, OPC); if (x[0] && x[0].text) return { texto: x[0].text, via: 'escala' }; if (!esq && modo === 'foto' && pos.length < 2) anota((await Z.readBarcodes(e, { ...OPC, returnErrors: true }))[0], k); }
  if (modo === 'rapido') return { visto: false, nitidez: 1 };
  const k = Math.min(1, 1600 / M), q = k < 1 ? escala(g, k) : g, zonas = esq ? [esq.map(p => [p[0] * k, p[1] * k])] : ubica(q);
  if (!esq) for (const z of pos.slice(0, 2)) { const x = await reconstruye(q, z.map(p => [p[0] * k, p[1] * k]), t0 + 60000); if (x) { return { texto: x, via: 'reconstruido' }; } }
  for (const z of zonas) for (const o of [...new Set([orienta(q, z), 0])]) { const x = await reconstruye(q, z.map((_, i) => z[(i + o) % 4]), t0 + 60000); if (x) { return { texto: x, via: 'reconstruido' }; } }
  return { visto: zonas.length > 0, nitidez: nitidez(g), zona: zonas[0] ? zonas[0].map(p => [p[0] / k, p[1] / k]) : null };
}
self.onmessage = async e => { const { id } = e.data; try { self.postMessage({ id, r: await lee(e.data) }); } catch (x) { self.postMessage({ id, error: String(x && x.message || x) }); } };
