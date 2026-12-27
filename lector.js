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

/* ── descifrado propio: corrige errores marcando como dudosas las partes que no se ven ── */
const BLO = {"10":[[4,72],[5,130],[8,192],[8,224]],"11":[[4,80],[5,150],[8,224],[11,264]],"12":[[4,96],[8,176],[10,260],[11,308]],"13":[[4,104],[9,198],[12,288],[16,352]],"14":[[4,120],[9,216],[16,320],[16,384]],"15":[[6,132],[10,240],[12,360],[18,432]],"16":[[6,144],[10,280],[17,408],[16,480]],"17":[[6,168],[11,308],[16,448],[19,532]],"18":[[6,180],[13,338],[18,504],[21,588]],"19":[[7,196],[14,364],[21,546],[25,650]],"20":[[8,224],[16,416],[20,600],[25,700]],"21":[[8,224],[17,442],[23,644],[25,750]],"22":[[9,252],[17,476],[23,690],[34,816]],"23":[[9,270],[18,504],[25,750],[30,900]],"24":[[10,300],[20,560],[27,810],[32,960]],"25":[[12,312],[21,588],[29,870],[35,1050]],"26":[[12,336],[23,644],[34,952],[37,1110]],"27":[[12,360],[25,700],[34,1020],[40,1200]],"28":[[13,390],[26,728],[35,1050],[42,1260]],"29":[[14,420],[28,784],[38,1140],[45,1350]],"30":[[15,450],[29,812],[40,1200],[48,1440]]};
const GE = new Uint8Array(512), GL = new Uint8Array(256); { let x = 1; for (let i = 0; i < 255; i++) { GE[i] = x; GL[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; } for (let i = 255; i < 512; i++) GE[i] = GE[i - 255]; }
const gm = (a, b) => a && b ? GE[GL[a] + GL[b]] : 0, gd = (a, b) => a ? GE[(GL[a] + 255 - GL[b]) % 255] : 0;
/* Reed-Solomon: c = palabra completa, ne = de corrección, er = posiciones dudosas */
function rs(c, ne, er) {
  const n = c.length, sy = m => { const s = []; let z = 0; for (let i = 0; i < ne; i++) { let v = 0; for (let k = 0; k < n; k++) v = gm(v, GE[i]) ^ m[k]; s.push(v); z |= v; } return z ? s : null; }, s = sy(c); if (!s) return c.slice(0, n - ne);
  let g = [1]; for (const p of er) { const x = GE[(n - 1 - p) % 255], q = [...g, 0]; for (let i = 0; i < g.length; i++) q[i + 1] ^= gm(g[i], x); g = q; } // g[i] = coeficiente de z^i
  let L = er.length, C = g.slice(), B = g.slice();
  for (let r = er.length; r < ne; r++) { let d = 0; for (let i = 0; i < C.length; i++) if (r - i >= 0) d ^= gm(C[i], s[r - i]); B = [0, ...B]; if (d) { const T = C.slice(); while (T.length < B.length) T.push(0); for (let i = 0; i < B.length; i++) T[i] ^= gm(d, B[i]); if (2 * L <= r + er.length) { B = C.map(v => gd(v, d)); L = r + 1 + er.length - L; } C = T; } }
  while (C.length && !C[C.length - 1]) C.pop(); const gr = C.length - 1; if (gr * 2 > ne + er.length) return null;
  const W = new Array(ne).fill(0); for (let i = 0; i < ne; i++) for (let j = 0; j <= i && j < C.length; j++) W[i] ^= gm(C[j], s[i - j]);
  const o = c.slice(); let h = 0; for (let p = 0; p < n; p++) { const X = (n - 1 - p) % 255, xi = GE[(255 - X) % 255]; let v = 0, y = 1; for (let i = 0; i < C.length; i++) { v ^= gm(C[i], y); y = gm(y, xi); } if (v) continue; h++; let a = 0, b = 0; y = 1; for (let i = 0; i < ne; i++) { a ^= gm(W[i], y); y = gm(y, xi); } y = 1; for (let i = 1; i < C.length; i += 2) { b ^= gm(C[i], y); y = gm(y, gm(xi, xi)); } if (!b) return null; o[p] ^= gm(GE[X], gd(a, b)); }
  return h === gr && !sy(o) ? o.slice(0, n - ne) : null;
}
const MASC = [(r, c) => (r + c) % 2, r => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2, (r, c) => r * c % 2 + r * c % 3, (r, c) => (r * c % 2 + r * c % 3) % 2, (r, c) => ((r + c) % 2 + r * c % 3) % 2];
/* B: 1 = negro; con: qué tan seguro se ve cada módulo */
function descifra(B, con, N, cu) {
  const v = (N - 17) / 4, al = AL[v]; if (!al || !BLO[v]) return null; const u = al[al.length - 1], fu = new Uint8Array(N * N), z = (a, b, c, d) => { for (let r = a; r < b; r++) for (let k = c; k < d; k++) fu[r * N + k] = 1; };
  z(0, 9, 0, 9); z(0, 9, N - 8, N); z(N - 8, N, 0, 9); z(6, 7, 0, N); z(0, N, 6, 7); z(0, 6, N - 11, N - 8); z(N - 11, N - 8, 0, 6);
  for (const i of al) for (const j of al) if (!((i === 6 && (j === 6 || j === u)) || (j === 6 && i === u))) z(i - 2, i + 3, j - 2, j + 3);
  const or = []; let up = true; for (let c = N - 1; c > 0; c -= 2) { if (c === 6) c--; for (let k = 0; k < N; k++) { const r = up ? N - 1 - k : k; for (const q of [c, c - 1]) if (!fu[r * N + q]) or.push([r, q]); } up = !up; }
  const F1 = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]], F2 = [...Array(7)].map((_, i) => [N - 1 - i, 8]).concat([...Array(8)].map((_, i) => [8, N - 8 + i]));
  const bch = d => { let x = d << 10; for (let i = 14; i > 9; i--) if (x >> i & 1) x ^= 0x537 << (i - 10); return ((d << 10) | x) ^ 0x5412; }, ops = new Map;
  for (const F of [F1, F2]) for (let d = 0; d < 32; d++) { let h = 0; const w = bch(d); F.forEach(([r, c], i) => { if (B[r * N + c] !== (w >> (14 - i) & 1)) h++; }); ops.set(d, Math.min(ops.get(d) ?? 99, h)); }
  for (const [d] of [...ops].sort((a, b) => a[1] - b[1]).slice(0, cu ? 2 : 5)) {
    const [nb, te] = BLO[v][[1, 0, 3, 2][d >> 3]], mk = MASC[d & 7], tc = or.length >> 3, ne = te / nb, cw = [], co = [];
    for (let i = 0; i < tc; i++) { let x = 0, m = 9; for (let k = 0; k < 8; k++) { const [r, c] = or[i * 8 + k]; x = x << 1 | (B[r * N + c] ^ (mk(r, c) === 0 ? 1 : 0)); m = Math.min(m, con[r * N + c]); } cw.push(x); co.push(m); }
    const td = tc - te, ch = Math.floor(td / nb), g1 = nb - td % nb, D = [...Array(nb)].map(() => []), P = D.map(() => []); let p = 0; const pon = b => { D[b].push(cw[p]); P[b].push(co[p]); p++; };
    for (let i = 0; i <= ch; i++) for (let b = 0; b < nb; b++) if (i < ch || b >= g1) pon(b); for (let i = 0; i < ne; i++) for (let b = 0; b < nb; b++) pon(b);
    const da = []; let mal = 0; let bien = 0; for (let b = 0; b < nb && (cu || !mal); b++) { const od = P[b].map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]).map(x => x[1]); let r = null; for (let k = 0; k <= ne - 6 && !r; k += 4) r = rs(D[b], ne, od.slice(0, k)); if (!r) mal = 1; else { bien++; da.push(...r); } } if (cu) cu.b = Math.max(cu.b || 0, bien / nb);
    if (mal) continue; let bi = 0; const lee = n => { let x = 0; while (n--) { x = x * 2 + (da[bi >> 3] >> (7 - bi % 8) & 1); bi++; } return x; }; let t = '';
    while (bi + 4 <= da.length * 8) { const m = lee(4); if (!m) break; if (m === 4) { const n = lee(v < 10 ? 8 : 16); if (bi + n * 8 > da.length * 8) return null; for (let i = 0; i < n; i++) t += String.fromCharCode(lee(8)); } else if (m === 2) { const A = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:', n = lee(v < 27 ? 11 : 13); for (let i = 0; i + 1 < n; i += 2) { const x = lee(11); t += A[x / 45 | 0] + A[x % 45]; } if (n % 2) t += A[lee(6)]; } else if (m === 1) { const n = lee(v < 27 ? 12 : 14); for (let i = 0; i < n; i += 3) { const q = Math.min(3, n - i); t += String(lee([0, 4, 7, 10][q])).padStart(q, '0'); } } else return null; }
    if (cuadra(t)) return t;
  }
  return null;
}
/* el enlace trae el CUFE dos veces: suelto y dentro de su firma. Si coinciden, la lectura es buena */
function cuadra(t) { const c = /[?&]chFE=([^&]+)/i.exec(t), j = /[?&]jwt=[\w-]+\.([\w-]+)\./i.exec(t); if (!c || !j) return /^https:\/\/dgi-fep[\w.-]*\.mef\.gob\.pa\/[\x21-\x7e]+$/i.test(t); try { return atob(j[1].replace(/-/g, '+').replace(/_/g, '/')).includes(c[1]); } catch (e) { return false; } }
const mediaN = (a, N, r) => difumina({ w: N, h: N, a }, r).a;
/* dos hojas: lo de antes y lo de después del doblez se leen con cuadrículas separadas */
async function dobleces(g, esq, hasta) {
  for (const gira of [0, 1]) { const t = dobla(g, gira ? [esq[0], esq[3], esq[2], esq[1]] : esq, gira, hasta); if (t) return t; if (Date.now() > hasta) break; }
  return null;
}
function dobla(g, esq, gira, hasta) {
  const T = 1320, mg = 90, H = homografia([[mg, mg], [T - mg, mg], [T - mg, T - mg], [mg, T - mg]], esq), lado = Math.hypot(esq[1][0] - esq[0][0], esq[1][1] - esq[0][1]), L = difumina(g, Math.max(8, Math.round(lado / 9))), g1 = { w: g.w, h: g.h, a: g.a.map((v, i) => v / (L.a[i] + 1)) }, n0 = { w: T, h: T, a: new Float32Array(T * T) };
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const d = H[6] * x + H[7] * y + 1; n0.a[y * T + x] = cub(g1, (H[0] * x + H[1] * y + H[2]) / d, (H[3] * x + H[4] * y + H[5]) / d); }
  const n = difumina(n0, 1), W = T - 2 * mg, ca = [];
  for (const v in AL) {
    const N = 17 + 4 * v, s = W / N, al = AL[v], u = al[al.length - 1], es = al.filter(i => i !== 6), f = (x, y) => busca(n, x, y, s, FIN, 34, 3.4), tl = f(mg + 3.5 * s, mg + 3.5 * s), tr = f(T - mg - 3.5 * s, mg + 3.5 * s), bl = f(mg + 3.5 * s, T - mg - 3.5 * s); if (tl[0] + tr[0] < 1) continue;
    const ux = [(tr[1] - tl[1]) / (N - 7), (tr[2] - tl[2]) / (N - 7)], fi = []; let to = 0;
    for (const i of al) { let m = [-9]; for (let dy = -7; dy <= 7; dy += .7) { let q = 0, k = 0; const l = []; for (const j of al) { if ((i === 6 && (j === 6 || j === u)) || (j === 6 && i === u)) continue; const r = busca(n, tl[1] + (j - 3) * ux[0] + (i - 3) * (bl[1] - tl[1]) / (N - 7), tl[2] + (j - 3) * ux[1] + (i - 3 + dy) * s, s, ALI, s * 1.3, 4); q += r[0]; k++; l.push([i, j, ...r]); } q /= k; if (q > m[0]) m = [q, dy, l]; } fi.push({ i, q: m[0], dy: m[1], l: m[2] }); to += m[0]; }
    ca.push({ v: +v, N, s, al, tl, tr, bl, fi, q: to / al.length });
  }
  ca.sort((a, b) => b.q - a.q); 
  for (const c of ca.slice(0, 2)) {
    const { N, s, al, tl, tr, bl, fi } = c; if (self.VERD) console.log('dobla', gira, c.v, c.q.toFixed(2), fi.map(f => f.dy.toFixed(1) + ':' + f.q.toFixed(2)).join(' '));
    const afina = l => l.map(p => { const r = busca(n, p[3], p[4], s, ALI, s * .8, 1.2); return [p[0], p[1], ...r]; });
    const pt = fi.map(f => afina(f.l).filter(p => p[2] > .5));
    for (let k = 1; k < al.length; k++) { // el doblez cae entre la fila k-1 y la k
      const up = [[3, 3, ...tl], [3, N - 4, ...tr], ...pt.slice(0, k).flat()], dn = [...(bl[0] > .4 ? [[N - 4, 3, ...bl]] : []), ...pt.slice(k).flat()]; if (up.length < 3 || dn.length < 4) continue;
      // vuelve a buscar los patrones flojos donde los demás dicen que deben estar
      for (const [G, ini] of [[up, 0], [dn, 1]]) for (let it = 0; it < 3; it++) { const bu = G.filter(p => p[2] > .75); if (bu.length < 3 || !(new Set(bu.map(p => p[0])).size > 1)) break; const M = afin(bu, it > 0 && bu.length > 5); const fa = []; for (const i of ini ? al.slice(k) : al.slice(0, k)) for (const j of al) if (!((i === 6 && (j === 6 || j === al[al.length - 1])) || (j === 6 && i === al[al.length - 1]))) fa.push([i, j]); const nv = fa.map(([i, j]) => { const [x, y] = M(i, j), r = busca(n, x, y, s, ALI, s * (it ? 1 : 2), 1.6); return [i, j, ...r]; }).filter(p => p[2] > .5); const fp = ini ? [[N - 4, 3]] : [[3, 3], [3, N - 4]]; for (const [i, j] of fp) { const [x, y] = M(i, j), r = busca(n, x, y, s, FIN, s * 1.5, 2); if (r[0] > .4) nv.push([i, j, ...r]); } G.splice(0, G.length, ...nv); }
      if (self.VERD) console.log(' puntos', up.map(p => p[2].toFixed(2)).join(' '), '|', dn.map(p => p[2].toFixed(2)).join(' '));
      if (up.length < 3 || dn.length < 4) continue;
      const af = P => { const A = [0, 1].map(() => [[0, 0, 0], [0, 0, 0], [0, 0, 0]]), b = [[0], [0], [0]].map(() => [0, 0]); for (const p of P) { const f = [p[1], p[0], 1]; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) A[0][i][j] += f[i] * f[j]; b[i][0] += f[i] * p[3]; b[i][1] += f[i] * p[4]; } } return resuelve(A[0].map((r, i) => r.map((v, j) => v + (i === j ? 1e-6 : 0))), b); };
      const lee1 = leeDoblez(n, N, s, up, dn, af, al[k - 1], al[k], hasta, gira); if (lee1) return lee1; if (Date.now() > hasta) return null;
    }
  }
  return null;
}
/* ajuste por mínimos cuadrados, recto o con perspectiva suave */
function afin(P, cu) { const F = (r, c) => cu ? [1, r / 50, c / 50, r * c / 2500] : [1, r / 50, c / 50], m = cu ? 4 : 3, A = [...Array(m)].map(() => Array(m).fill(0)), b = [...Array(m)].map(() => [0, 0]); for (const p of P) { const f = F(p[0], p[1]); for (let i = 0; i < m; i++) { for (let j = 0; j < m; j++) A[i][j] += f[i] * f[j]; b[i][0] += f[i] * p[3]; b[i][1] += f[i] * p[4]; } A[0][0] += 1e-9; } const w = resuelve(A.map((r, i) => r.map((v, j) => v + (i === j ? 1e-4 : 0))), b); return (r, c) => { const f = F(r, c); return [0, 1].map(k => f.reduce((t, v, i) => t + v * w[i][k], 0)); }; }
function leeDoblez(n, N, s, up, dn, af, r0, r1, hasta, gira) {
  const U = af(up), fila = (Q, r, c) => [Q[0][0] * c + Q[1][0] * r + Q[2][0], Q[0][1] * c + Q[1][1] * r + Q[2][1]];
  // hoja de abajo: superficie suave por sus patrones
  const m = dn.length, K = (a, b) => { const q = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2; return q ? q * Math.log(q) : 0; }, P = dn.map(p => [p[0] / N, p[1] / N]), A = [], Bb = []; for (let i = 0; i < m; i++) { A.push([...P.map((q, j) => K(P[i], q) + (i === j ? 2e-3 : 0)), 1, ...P[i]]); Bb.push([dn[i][3], dn[i][4]]); } for (let k = 0; k < 3; k++) { A.push([...P.map(p => k ? p[k - 1] : 1), 0, 0, 0]); Bb.push([0, 0]); } const w = resuelve(A, Bb);
  const lo = new Float32Array(N * N * 2), hi = new Float32Array(N * N * 2); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const p = [y / N, x / N]; let a = w[m][0] + w[m + 1][0] * p[0] + w[m + 2][0] * p[1], b = w[m][1] + w[m + 1][1] * p[0] + w[m + 2][1] * p[1]; for (let i = 0; i < m; i++) { const q = K(p, P[i]); a += w[i][0] * q; b += w[i][1] * q; } lo[(y * N + x) * 2] = a; lo[(y * N + x) * 2 + 1] = b; }
  // contraste local: en el centro de un módulo bien puesto siempre hay blanco o negro claro
  const me = difumina(n, Math.round(s * 2.6)), E = { w: n.w, h: n.h, a: n.a.map((v, i) => Math.abs(v - me.a[i])) };
  const R = r1 + 2, corta = Math.max(8, r0 - 4), nota = (Q, h) => { let t = 0, k = 0; for (let r = 0; r < h; r++) for (let c = 0; c < N; c += 1) { const [x, y] = fila(Q, r, c); t += en(E, x, y); k++; } return t / k; };
  let Q = U.map(f => f.slice()), v = nota(Q, corta); for (let it = 0; it < 4; it++) for (const [i, j, st] of [[1, 1, .12], [0, 1, .02], [2, 1, .8], [2, 0, .8], [1, 0, .12], [0, 0, .02]]) for (let d = -8; d <= 8; d++) { const X = Q.map(f => f.slice()); X[i][j] += d * st / (1 + it); const q = nota(X, corta); if (q > v) { v = q; Q = X; } }
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { const [x, y] = fila(Q, r, c); hi[(r * N + c) * 2] = x; hi[(r * N + c) * 2 + 1] = y; }
  // abajo, cerca del doblez el papel se curva: sigue cada fila hacia arriba con paso variable
  const W = 10, ce = [], Dv = [], rows = []; for (let r = R; r >= Math.max(0, r0 - 2); r--) rows.push(r); const p0 = (lo[(r1 * N + 5) * 2 + 1] - lo[((r1 - 1) * N + 5) * 2 + 1]) || s;
  for (let c0 = 0; c0 + W <= N; c0 += 4) {
    const my = r => { let t = 0; for (let i = 0; i < W; i++) t += lo[(r * N + c0 + i) * 2 + 1]; return t / W; }, b0 = my(R), n0 = Math.ceil(rows.length * p0 * 1.25), pf = rows.map(r => { const q = new Float32Array(n0 + 4), m = my(r); for (let y = 0; y < n0 + 4; y++) { let t = 0; for (let i = 0; i < W; i++) { const k = (r * N + c0 + i) * 2; t += en(E, lo[k], b0 - n0 + y + lo[k + 1] - m); } q[y] = t / W; } return q; });
    const a = Math.round(p0 * .55), z = Math.round(p0 * 1.18), DP = rows.map(() => new Float32Array(n0 + 4).fill(-1e9)), bk = rows.map(() => new Int16Array(n0 + 4)); for (let q = -3; q <= 3; q++) DP[0][n0 + q] = pf[0][n0 + q];
    for (let i = 1; i < rows.length; i++) for (let y = 0; y < n0 + 4; y++) { let mj = -1e9, b = 0; for (let st = a; st <= z; st++) { const k = y + st; if (k >= n0 + 4) break; const q = (st - p0) / 15 * (15 / s), x = DP[i - 1][k] - (st < p0 ? .0012 : .004) * q * q * 1; if (x > mj) { mj = x; b = st; } } DP[i][y] = mj + pf[i][y]; bk[i][y] = b; }
    let j = 0; const u = DP[rows.length - 1]; for (let y = 0; y < u.length; y++) if (u[y] > u[j]) j = y; const pa = [j]; for (let i = rows.length - 1; i > 0; i--) { j += bk[i][j]; pa.push(j); } pa.reverse(); ce.push(c0 + (W - 1) / 2); Dv.push(pa.map((y, i) => b0 - n0 + y - my(rows[i])));
  }
  rows.forEach((r, i) => { for (let c = 0; c < N; c++) { let k = 0; while (k < ce.length - 2 && ce[k + 1] < c) k++; const t = Math.max(0, Math.min(1, (c - ce[k]) / (ce[k + 1] - ce[k]))); lo[(r * N + c) * 2 + 1] += Dv[k][i] * (1 - t) + Dv[k + 1][i] * t; } });
  // línea del doblez: la que deja más contraste a cada lado
  const fij = new Int8Array(N * N).fill(-1), al = AL[(N - 17) / 4], ul = al[al.length - 1], pon = (r, c, X) => { const o = X.n >> 1; for (let y = 0; y < X.n; y++) for (let x = 0; x < X.n; x++) { const Y = r - o + y, k = c - o + x; if (Y >= 0 && Y < N && k >= 0 && k < N) fij[Y * N + k] = X.a[y * X.n + x]; } }; for (let k = 8; k < N - 8; k++) fij[6 * N + k] = fij[k * N + 6] = k % 2; for (const i of al) for (const j of al) if (!((i === 6 && (j === 6 || j === ul)) || (j === 6 && i === ul))) pon(i, j, ALI); pon(3, 3, FIN); pon(3, N - 4, FIN); pon(N - 4, 3, FIN);
  const xa = hi[0], xb = hi[(N - 1) * 2], ya = hi[r0 * N * 2 + 1] - 2 * s, yb = lo[r1 * N * 2 + 1] + 2 * s;
  // prueba líneas y se queda con la que más bloques corrige; luego la mueve de a poco
  const Mh = new Float32Array(N * N), Ml = new Float32Array(N * N); for (let i = 0; i < N * N; i++) { Mh[i] = en(n, hi[i * 2], hi[i * 2 + 1]); Ml[i] = en(n, lo[i * 2], lo[i * 2 + 1]); }
  const prueba = (y1, y2, rr = 5) => { const F = x => y1 + (y2 - y1) * (x - xa) / (xb - xa), M = new Float32Array(N * N), V = new Float32Array(N * N); for (let i = 0; i < N * N; i++) { const r = i / N | 0, dh = r < R + 2 ? F(hi[i * 2]) - hi[i * 2 + 1] : -999, dl = lo[i * 2 + 1] - F(lo[i * 2]), a = dh > dl; M[i] = a ? Mh[i] : Ml[i]; V[i] = Math.max(dh, dl); }
    const q = mediaN(M, N, rr); let e = 0, k = 0; for (let i = 0; i < N * N; i++) if (fij[i] >= 0) { k++; if ((M[i] > q[i] ? 1 : 0) !== fij[i]) e++; } if (e / k > .2) return { b: 0, e: e / k };
    const B = new Uint8Array(N * N), C = new Float32Array(N * N); for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { const i = r * N + c, k = gira ? c * N + r : i; B[k] = M[i] > q[i] ? 0 : 1; C[k] = V[i] > s * .3 ? Math.abs(M[i] - q[i]) : 0; } const cu = {}, t = descifra(B, C, N, cu); return { t, b: cu.b || 0, e: e / k }; };
  let top = []; const pb = s * 2; for (let y1 = ya; y1 <= yb; y1 += pb) for (let y2 = ya; y2 <= yb; y2 += pb) { const r = prueba(y1, y2); if (r.t) return r.t; top.push([r.b - r.e, y1, y2, 5]); if (Date.now() > hasta) return null; }
  top.sort((a, b) => b[0] - a[0]); if (self.VERD) console.log(' filas', r0, r1, 'nota', v.toFixed(3), 'mejores', top.slice(0, 4).map(l => l.map(x => x.toFixed(2)).join('/')).join(' '));
  if (top[0][0] < .02) return null;
  for (let m of top.slice(0, 3)) for (let p = s; p > s * .3; p /= 2) for (const [a, b, rr] of [[1, 0, 5], [-1, 0, 5], [0, 1, 5], [0, -1, 5], [1, 1, 5], [-1, -1, 5], [0, 0, 3], [0, 0, 8]]) { const r = prueba(m[1] + a * p, m[2] + b * p, rr); if (r.t) return r.t; if (r.b - r.e > m[0]) m = [r.b - r.e, m[1] + a * p, m[2] + b * p]; if (Date.now() > hasta) return null; }
  return null;
}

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
  if (modo === 'foto') for (const z of [...pos.slice(0, 1).map(z => z.map(p => [p[0] * k, p[1] * k])), ...zonas.filter(z => Math.hypot(z[1][0] - z[0][0], z[1][1] - z[0][1]) < q.w * .9).slice(0, 2)]) { const o = orienta(q, z), x = await dobleces(q, z.map((_, i) => z[(i + o) % 4]), Date.now() + 40000); if (x) return { texto: x, via: 'doblado' }; }
  return { visto: zonas.length > 0, nitidez: nitidez(g), zona: zonas[0] ? zonas[0].map(p => [p[0] / k, p[1] / k]) : null };
}
self.onmessage = async e => { const { id } = e.data; try { self.postMessage({ id, r: await lee(e.data) }); } catch (x) { self.postMessage({ id, error: String(x && x.message || x) }); } };
