// Форма экрана: дуга и колонна
// Часть калькулятора LED-экранов. Файлы подключаются по порядку номеров и работают в общей области видимости.

// =====================================================================
//  Форма экрана: дуга и колонна. Изгиб считается как в калькуляторе изгиба:
//  гибкие модули — по таблице производителя, кабинеты 500×500 — по замкам.
//  Ширина экрана для изогнутого экрана — длина по дуге (развёртка).
// =====================================================================
const PI = Math.PI,
  TAU = 2 * Math.PI,
  BTOL = 0.001;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fin = (v, d) => (Number.isFinite(v) ? v : d);
function nf(v, d) {
  if (!Number.isFinite(v)) return "∞";
  if (d === undefined) d = Math.abs(v) < 100 ? 1 : 0;
  return v.toLocaleString("ru-RU", { maximumFractionDigits: d, minimumFractionDigits: 0 });
}
const mmT = (v, d) => nf(v, d) + " мм";
const degT = (v, d = 1) => nf(v, d) + "°";
function inStr(v, d = 1) {
  if (!Number.isFinite(v)) return "";
  const p = 10 ** d;
  return String(Math.round(v * p) / p).replace(".", ",");
}
function parseNum(str) {
  if (str == null) return NaN;
  const t = String(str).replace(/[\s ]/g, "").replace(",", ".");
  if (t === "") return NaN;
  return Number(t);
}
function bplural(n, f) {
  if (Math.abs(n - Math.round(n)) > 1e-9) return f[1];
  n = Math.abs(Math.round(n)) % 100;
  const n1 = n % 10;
  if (n > 10 && n < 20) return f[2];
  if (n1 > 1 && n1 < 5) return f[1];
  if (n1 === 1) return f[0];
  return f[2];
}
const MODW = ["модуль", "модуля", "модулей"],
  CABW = ["кабинет", "кабинета", "кабинетов"];
let UW = MODW,
  US = "мод.";
const nMod = (n) => nf(n, Math.abs(n - Math.round(n)) < 1e-6 ? 0 : 2) + " " + bplural(n, UW);
function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}

// Гибкие модули серии R 320×160: таблица производителя. rIn/aIn — внутрь (вогнутый), rOut/aOut — наружу (выпуклый)
const BMODS = [
  { id: "in12", env: "in", pitch: "1.2", w: 320, h: 160, rIn: 611.15, aIn: 30, rOut: 611.15, aOut: 30 },
  { id: "in15", env: "in", pitch: "1.5", w: 320, h: 160, rIn: 152.79, aIn: 120, rOut: 203.72, aOut: 90 },
  { id: "in18", env: "in", pitch: "1.8", w: 320, h: 160, rIn: 152.79, aIn: 120, rOut: 203.72, aOut: 90 },
  { id: "in20", env: "in", pitch: "2", w: 320, h: 160, rIn: 152.79, aIn: 120, rOut: 203.72, aOut: 90 },
  { id: "in25", env: "in", pitch: "2.5", w: 320, h: 160, rIn: 152.79, aIn: 120, rOut: 203.72, aOut: 90 },
  { id: "in30", env: "in", pitch: "3", w: 320, h: 160, rIn: 152.79, aIn: 120, rOut: 203.72, aOut: 90 },
  { id: "out25", env: "out", pitch: "2.5", w: 320, h: 160, rIn: 509.5, aIn: 36, rOut: 509.5, aOut: 36 },
  { id: "out30", env: "out", pitch: "3", w: 320, h: 160, rIn: 509.5, aIn: 36, rOut: 509.5, aOut: 36 },
  { id: "out40", env: "out", pitch: "4", w: 320, h: 160, rIn: 509.5, aIn: 36, rOut: 509.5, aOut: 36 },
].map((m) => Object.assign({ kind: "soft", cab: false }, m));
const ENV_TXT = { in: "помещение", out: "улица" };
// Кабинеты 500×500: жёсткие гнутся только в замках (шаг 2,5°), у гибкого гнётся полотно — 22° на кабинет
const FLEX_R = 500 / ((22 * PI) / 180);
const BCABS = [
  {
    id: "cab10",
    kind: "rigid",
    cab: true,
    w: 500,
    h: 500,
    aMax: 10,
    step: 2.5,
    short: "жёсткий кабинет, замки до 10°",
    label: "Жёсткий кабинет · замки до 10°",
  },
  {
    id: "cab15",
    kind: "rigid",
    cab: true,
    w: 500,
    h: 500,
    aMax: 15,
    step: 2.5,
    short: "жёсткий кабинет, замки до 15°",
    label: "Жёсткий кабинет · замки до 15°",
  },
  {
    id: "cabflex",
    kind: "soft",
    cab: true,
    w: 500,
    h: 500,
    rIn: FLEX_R,
    rOut: FLEX_R,
    aDeg: 22,
    short: "гибкий кабинет, до 22°",
    label: "Гибкий кабинет · полотно до 22°",
  },
];
const BEND_CABINET = "500×500 мм";
// Модуль Q того же шага, что мягкий R: разрешение одинаковое
const PITCH_OF = { "Q1.25": "1.2", "Q1.53": "1.5", "Q1.86": "1.8", Q2: "2", "Q2.5": "2.5", Q3: "3", Q4: "4" };

const bstate = {
  kind: "std",
  lock: "cab10",
  lastStd: null,
  lastSoft: null,
  lastCabMod: null,
  shape: "flat",
  preset: null,
  custom: { rIn: NaN, rOut: NaN },
  dirArc: "concave",
  dirRing: "convex",
  angle: null,
  alpha: null,
  ringRef: "screen",
  thick: 0,
  margin: 20,
};
let BD = null; // расчёт изгиба для текущего экрана (null — плоский)

// ---------- геометрия ----------
const XSTAR = (() => {
  let lo = 2,
    hi = 3;
  for (let i = 0; i < 80; i++) {
    const m = (lo + hi) / 2;
    m * Math.sin(m) - (1 - Math.cos(m)) > 0 ? (lo = m) : (hi = m);
  }
  return (lo + hi) / 2;
})();
const KMAX = (1 - Math.cos(XSTAR)) / (2 * XSTAR);
function sincInv(k) {
  let lo = 1e-12,
    hi = PI;
  for (let i = 0; i < 90; i++) {
    const m = (lo + hi) / 2;
    Math.sin(m) / m > k ? (lo = m) : (hi = m);
  }
  return (lo + hi) / 2;
}
function sagInv(k) {
  let lo = 1e-12,
    hi = XSTAR;
  for (let i = 0; i < 90; i++) {
    const m = (lo + hi) / 2;
    (1 - Math.cos(m)) / (2 * m) < k ? (lo = m) : (hi = m);
  }
  return (lo + hi) / 2;
}
function statusOfR(R, Rmin, Rsafe) {
  if (!Number.isFinite(R)) return "ok";
  if (R < Rmin * (1 - BTOL)) return "crit";
  if (R < Rmin * (1 + BTOL) || R < Rsafe * (1 - BTOL)) return "warn";
  return "ok";
}
const DIR_TXT = { concave: "светодиоды внутрь", convex: "светодиоды наружу" };
const RANK = { ok: 0, info: 0, warn: 1, crit: 2 };

// жёсткие кабинеты: цепочка плоских кабинетов, повёрнутых в замках на угол a
function lensFor(L, lenA) {
  const n = Math.floor(L / lenA + 1e-9),
    rem = L - n * lenA,
    out = Array(n).fill(lenA);
  if (rem > 0.5) out.push(rem);
  return out;
}
function profileRigid(lenA, lens, a) {
  const pts = [],
    seam = [],
    part = [];
  if (a <= 0) {
    const L = lens.reduce((x, y) => x + y, 0);
    let u = 0;
    pts.push([-L / 2, 0]);
    seam.push(true);
    lens.forEach((l) => {
      u += l;
      pts.push([u - L / 2, 0]);
      seam.push(true);
      part.push(l < lenA - 0.5);
    });
    return { pts, seam, part };
  }
  const Rc = lenA / (2 * Math.sin(a / 2));
  const angs = lens.map((l) => (l >= lenA - 0.5 ? a : 2 * Math.asin(Math.min(1, l / (2 * Rc)))));
  const Th = angs.reduce((x, y) => x + y, 0);
  let phi = -Th / 2;
  pts.push([Rc * Math.sin(phi), Rc * Math.cos(phi)]);
  seam.push(true);
  angs.forEach((da, i) => {
    phi += da;
    pts.push([Rc * Math.sin(phi), Rc * Math.cos(phi)]);
    seam.push(true);
    part.push(lens[i] < lenA - 0.5);
  });
  return { pts, seam, part, Rc, Th };
}
function profileSoft(lenA, R, L) {
  const pts = [],
    seam = [],
    part = [],
    flat = !Number.isFinite(R);
  const edges = [];
  for (let k = 0; k * lenA < L - 0.5; k++) edges.push(k * lenA);
  edges.push(L);
  const push = (u, isSeam) => {
    if (flat) pts.push([u - L / 2, 0]);
    else {
      const phi = (u - L / 2) / R;
      pts.push([R * Math.sin(phi), R * Math.cos(phi)]);
    }
    seam.push(isSeam);
  };
  push(0, true);
  for (let i = 0; i < edges.length - 1; i++) {
    const u0 = edges[i],
      u1 = edges[i + 1],
      partial = u1 - u0 < lenA - 0.5;
    const sub = flat ? 1 : clamp(Math.ceil((((u1 - u0) / R) * 180) / PI / 3), 1, 24);
    for (let j = 1; j <= sub; j++) {
      push(u0 + ((u1 - u0) * j) / sub, j === sub);
      part.push(partial);
    }
  }
  return { pts, seam, part };
}
function chordDepth(pts) {
  const a = pts[0],
    b = pts[pts.length - 1],
    dx = b[0] - a[0],
    dy = b[1] - a[1],
    ch = Math.hypot(dx, dy);
  let d = 0;
  if (ch < 1e-6)
    pts.forEach((p) => {
      d = Math.max(d, Math.hypot(p[0] - a[0], p[1] - a[1]));
    });
  else
    pts.forEach((p) => {
      d = Math.max(d, Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / ch);
    });
  return { chord: ch, depth: d };
}
function rigidArcGeom(L, lenA, aDeg) {
  const pf = profileRigid(lenA, lensFor(L, lenA), (aDeg * PI) / 180);
  const cd = chordDepth(pf.pts);
  return { theta: pf.Th || 0, chord: cd.chord, depth: cd.depth, R: pf.Rc || Infinity };
}
const rigidR = (lenA, aDeg) => lenA / (2 * Math.sin((aDeg * PI) / 360));
function rigidDref(b, R, Rf) {
  return b.s.ringRef === "screen" ? 2 * R : b.dir === "convex" ? 2 * (Rf - b.t) : 2 * (Rf + b.t);
}
function dRefFromR(R, s, dir, t) {
  return s.ringRef === "screen" ? 2 * R : dir === "convex" ? 2 * (R - t) : 2 * (R + t);
}
function rFromDRef(D, s, dir, t) {
  return s.ringRef === "screen" ? D / 2 : dir === "convex" ? D / 2 + t : D / 2 - t;
}
// варианты замкнутой колонны из жёстких кабинетов: угол в замках делит 360° без остатка
function closeOpts(b) {
  const out = [];
  for (let a = b.step; a <= b.aMax + 1e-9; a += b.step) {
    const N = 360 / a;
    if (Math.abs(N - Math.round(N)) > 1e-6) continue;
    const R = rigidR(b.lenA, a),
      Rf = R * Math.cos((a * PI) / 360);
    out.push({ a, N: Math.round(N), R, Rf, D: rigidDref(b, R, Rf) });
  }
  return out.sort((x, y) => x.D - y.D);
}

// ---------- из чего экран ----------
// Модуль Q того же шага, что мягкий R (разрешение одинаковое)
const MOD_OF = { 1.2: "Q1.25", 1.5: "Q1.53", 1.8: "Q1.86", 2: "Q2", 2.5: "Q2.5", 3: "Q3", 4: "Q4" };
const STD_MODS = Object.keys(MODULES); // обычные модули — до добавления мягких
const softName = (m) => `R${m.pitch} · ${ENV_TXT[m.env]}`;
// гибкие модули R — отдельные позиции в списке модулей
for (const m of BMODS)
  MODULES[softName(m)] = { res: MODULES[MOD_OF[m.pitch]].res.slice(), size: [320, 160], soft: m.id };
// свой гибкий модуль: разрешение как у обычного, предел изгиба вводится вручную
for (const n of STD_MODS) MODULES[n + " · свой предел"] = Object.assign({}, MODULES[n], { soft: "custom", base: n });
const KIND_NAME = {
  std: "обычный",
  soft: "гибкие модули",
  lock: "кабинеты 500×500 на замках",
  flexcab: "гибкий кабинет 500×500",
};
const fits500 = (m) => isMultiple(500, m.size[0]) && isMultiple(500, m.size[1]);
// что гнётся — из выбранного типа и модуля
function derivePreset() {
  if (bstate.kind === "soft") return (MODULES[moduleSel.value] || {}).soft || null;
  if (bstate.kind === "lock") return bstate.lock;
  if (bstate.kind === "flexcab") return "cabflex";
  return null;
}
function belemOf(m) {
  const p = bstate.preset;
  if (p === "custom")
    return {
      id: "custom",
      kind: "soft",
      cab: false,
      w: m.size[0],
      h: m.size[1],
      rIn: bstate.custom.rIn,
      rOut: bstate.custom.rOut,
    };
  return BCABS.find((c) => c.id === p) || BMODS.find((x) => x.id === p) || null;
}
function elemName(e) {
  if (e.cab) return e.short;
  return e.id === "custom"
    ? "свой предел изгиба"
    : "гибкий модуль P" + e.pitch.replace(".", ",") + " (" + ENV_TXT[e.env] + ")";
}

// ---------- расчёт ----------
function computeBend(r) {
  if (!r || bstate.kind === "std" || bstate.shape === "flat") return null;
  const s = bstate;
  const e = s.preset ? belemOf(r.m) : null;
  if (!e) return null;
  UW = e.cab ? CABW : MODW;
  US = e.cab ? "каб." : "мод.";
  const lenA = e.cab ? e.w : r.m.size[0],
    lenH = e.cab ? e.h : r.m.size[1];
  const ring = s.shape === "ring",
    dir = ring ? s.dirRing : s.dirArc;
  const b = {
    s,
    e,
    lenA,
    lenH,
    ring,
    dir,
    rigid: e.kind === "rigid",
    checks: [],
    error: null,
    L: r.W,
    Hs: r.H,
    margin: clamp(fin(s.margin, 20), 0, 500) / 100,
    t: Math.max(0, fin(s.thick, 0)),
  };
  b.nW = r.W / lenA;
  b.nH = r.H / lenH;
  if (b.rigid) return computeRigidB(b);
  const Rmin = dir === "concave" ? e.rIn : e.rOut;
  b.Rmin = Rmin;
  b.Rsafe = Rmin * (1 + b.margin);
  if (!(Rmin > 0)) {
    b.error = "Укажите минимальный радиус изгиба модуля внутрь и наружу — его даёт производитель.";
    return finishB(b);
  }
  if (ring) {
    b.R = b.L / TAU;
    b.theta = TAU;
    b.flat = false;
    b.closes = true;
    b.nUse = Math.round(b.nW);
    b.gap = 0;
    b.Dref = dRefFromR(b.R, s, dir, b.t);
  } else {
    if (s.angle == null) s.angle = Math.max(1, Math.min(90, Math.floor(((b.L / b.Rsafe) * 180) / PI)));
    const a = clamp(fin(s.angle, 0), 0, 360);
    b.theta = (a * PI) / 180;
    b.flat = a <= 0;
    b.R = b.flat ? Infinity : b.L / b.theta;
  }
  b.chord = b.flat ? b.L : 2 * b.R * Math.sin(b.theta / 2);
  b.depth = b.flat ? 0 : b.R * (1 - Math.cos(b.theta / 2));
  b.degPerMod = b.flat ? 0 : ((lenA / b.R) * 180) / PI;
  b.degMax = ((lenA / Rmin) * 180) / PI;
  b.frameR = b.t > 0 && !b.flat ? (dir === "convex" ? b.R - b.t : b.R + b.t) : null;
  b.bend = statusOfR(b.R, Rmin, b.Rsafe);
  b.atLimit = !b.flat && b.R >= Rmin * (1 - BTOL) && b.R < Rmin * (1 + BTOL);
  b.ratio = b.flat ? Infinity : b.R / Rmin;
  buildChecksB(b);
  return finishB(b);
}
function snapA(b, a) {
  return clamp(Math.round(a / b.step) * b.step, 0, b.aMax);
}
function computeRigidB(b) {
  const e = b.e,
    s = b.s,
    lenA = b.lenA;
  b.aMax = e.aMax;
  b.step = e.step;
  b.bend = "ok";
  if (b.ring) {
    // число кабинетов задаёт ширина экрана; замкнуть круг можно, если 360° ÷ число — допустимый угол замка
    const n = Math.max(1, Math.round(b.nW)),
      aNeed = 360 / n;
    let a,
      why = null;
    if (aNeed > b.aMax + 1e-9) {
      a = b.aMax;
      why = "few";
    } else if (aNeed < b.step - 1e-9) {
      a = b.step;
      why = "many";
    } else {
      const k = aNeed / b.step;
      if (Math.abs(k - Math.round(k)) < 1e-6) a = Math.round(k) * b.step;
      else {
        a = Math.floor(k + 1e-9) * b.step;
        why = "step";
      }
    }
    const ar = (a * PI) / 180;
    b.aNeed = aNeed;
    b.alpha = a;
    b.ringWhy = why;
    b.closes = !why;
    b.nUse = Math.min(n, Math.round(360 / a));
    b.R = lenA / (2 * Math.sin(ar / 2));
    b.Rface = b.R * Math.cos(ar / 2);
    b.theta = b.nUse * ar;
    b.flat = false;
    b.gap = b.theta < TAU - 1e-9 ? 2 * b.R * Math.sin((TAU - b.theta) / 2) : 0;
    b.Dref = rigidDref(b, b.R, b.Rface);
  } else {
    if (s.alpha == null)
      s.alpha = Math.max(0, Math.min(5, b.aMax, Math.floor(360 / Math.max(b.nW, 1) / b.step + 1e-9) * b.step));
    const a = snapA(b, fin(s.alpha, 0));
    b.alpha = a;
    b.flat = a <= 0;
    const g = rigidArcGeom(b.L, lenA, a);
    b.theta = g.theta;
    b.chord = g.chord;
    b.depth = g.depth;
    b.R = g.R;
    b.Rface = b.flat ? Infinity : b.R * Math.cos((a * PI) / 360);
  }
  b.degPerMod = b.alpha;
  b.frameR = b.t > 0 && !b.flat ? (b.dir === "convex" ? b.Rface - b.t : b.Rface + b.t) : null;
  buildChecksB(b);
  return finishB(b);
}
function finishB(b) {
  if (b.error) {
    b.status = "crit";
    return b;
  }
  b.status = b.checks.reduce((a, c) => (RANK[c.s] > RANK[a] ? c.s : a), "ok");
  return b;
}
function ringDiam(b, n) {
  return dRefFromR((n * b.lenA) / TAU, b.s, b.dir, b.t);
}

// Проверки. У действия либо apply() — меняет изгиб, либо width — новая ширина экрана, мм
function buildChecksB(b) {
  const C = b.checks,
    lenA = b.lenA,
    pct = Math.round(b.margin * 100) + "%",
    who = elemName(b.e) + ", " + DIR_TXT[b.dir];
  const wAct = (n) => ({
    label: n + " " + US + (b.ring ? " по кругу · Ø " + nf(ringDiam(b, n), 0) + " мм" : " · " + nf(n * lenA, 0) + " мм"),
    width: n * lenA,
  });
  if (b.rigid) {
    let title, text;
    if (b.flat) {
      title = "Кабинеты стоят ровно";
      text = "В замках 0° — экран плоский. Замки позволяют до " + degT(b.aMax) + " в каждую сторону.";
    } else {
      title = b.alpha >= b.aMax - 1e-9 ? "Замки на максимуме — " + degT(b.alpha) : "Углы в замках в пределах";
      text =
        degT(b.alpha) +
        " между соседними кабинетами из допустимых " +
        degT(b.aMax) +
        " (шаг " +
        degT(b.step) +
        "). Радиус по стыкам " +
        mmT(b.R) +
        ", до середины кабинета " +
        mmT(b.Rface) +
        ".";
    }
    C.push({ key: "bend", s: "ok", title, text, acts: [] });
    if (!b.ring && !b.flat) {
      const Nmax = 360 / b.alpha;
      if (b.theta > TAU + 1e-6) {
        const acts = [],
          aFit = Math.floor(360 / b.nW / b.step + 1e-9) * b.step,
          nFit = Math.floor(Nmax + 1e-9);
        if (aFit > 0)
          acts.push({
            label: "Угол в замках " + degT(aFit),
            apply: () => {
              bstate.alpha = aFit;
            },
          });
        acts.push({ label: "Ширина " + nFit + " " + US + " · " + nf(nFit * lenA, 0) + " мм", width: nFit * lenA });
        C.push({
          key: "over",
          s: "crit",
          title: "Экран заходит сам на себя",
          text:
            "При " +
            degT(b.alpha) +
            " в замках круг замыкается уже на " +
            nMod(Math.round(Nmax * 100) / 100) +
            ", а в экране " +
            nMod(b.nW) +
            ".",
          acts,
        });
      } else if (Math.abs(b.theta - TAU) < 1e-6) {
        C.push({
          key: "ring",
          s: "info",
          title: "Экран замкнулся в кольцо",
          text: "При " + degT(b.alpha) + " в замках " + nMod(b.nW) + " образуют замкнутую колонну.",
          acts: [
            {
              label: "Перейти в «Колонна»",
              apply: () => {
                bstate.shape = "ring";
                bstate.dirRing = bstate.dirArc;
              },
            },
          ],
        });
      }
    }
  } else {
    const st = b.bend,
      acts = [];
    let text, title;
    if (b.flat) {
      title = "Изгиба нет";
      text = "Экран плоский. Самый крутой допустимый изгиб для " + who + " — R " + mmT(b.Rmin, 1) + ".";
    } else if (st === "crit") {
      title = "Изгиб слишком крутой";
      text =
        "R " +
        mmT(b.R) +
        " меньше минимума " +
        mmT(b.Rmin, 1) +
        " (" +
        who +
        "). На каждый " +
        UW[0] +
        " приходится " +
        degT(b.degPerMod) +
        ", а можно только " +
        degT(b.degMax) +
        " — " +
        (b.e.cab ? "кабинет" : "модуль") +
        " может повредиться.";
    } else if (b.atLimit) {
      title = "Изгиб ровно на пределе";
      text = "R " + mmT(b.R) + " — это минимум (" + who + "). Запаса нет.";
    } else if (st === "warn") {
      title = "Изгиб близко к пределу";
      text =
        "R " +
        mmT(b.R) +
        " — всего на " +
        nf((b.ratio - 1) * 100, 0) +
        "% больше минимума " +
        mmT(b.Rmin, 1) +
        " (" +
        who +
        "), а запас задан " +
        pct +
        ".";
    } else {
      title = "Изгиб в пределах";
      text =
        "R " +
        mmT(b.R) +
        ", минимум " +
        mmT(b.Rmin, 1) +
        " (" +
        who +
        "). На " +
        UW[0] +
        " " +
        degT(b.degPerMod) +
        " из допустимых " +
        degT(b.degMax) +
        ".";
    }
    if (st !== "ok" && !b.flat) {
      if (!b.ring) {
        const thSafe = ((b.L / b.Rsafe) * 180) / PI,
          aSafe = Math.floor(Math.min(thSafe, 360) + 0.05);
        if (aSafe < bstate.angle)
          acts.push({
            label: "Угол " + aSafe + "°",
            apply: () => {
              bstate.angle = aSafe;
            },
          });
        const nSafe = Math.ceil((b.theta * b.Rsafe) / lenA - 1e-6);
        if (nSafe * lenA > b.L + 0.5)
          acts.push({ label: "Ширина " + nSafe + " " + US + " · " + nf(nSafe * lenA, 0) + " мм", width: nSafe * lenA });
      } else {
        acts.push(wAct(Math.ceil((TAU * b.Rsafe) / lenA - 0.01)));
      }
    }
    C.push({ key: "bend", s: st, title, text, acts });
    if (b.e.id === "custom")
      C.push({
        key: "custom",
        s: "info",
        title: "Предел изгиба задан вручную",
        text: "Модуля нет в таблице производителя — проверка идёт по введённым радиусам.",
        acts: [],
      });
  }
  // стык колонны
  if (b.ring && !b.rigid)
    C.push({
      key: "joint",
      s: "ok",
      title: "Стык сходится",
      text: "По кругу ровно " + nMod(b.nUse) + " — без щели, Ø " + mmT(b.Dref, 1) + ".",
      acts: [],
    });
  if (b.ring && b.rigid) {
    const opts = closeOpts(b);
    const optActs = () =>
      opts
        .slice(0, 5)
        .map((o) => ({ label: "Ø " + nf(o.D, 0) + " — " + o.N + " " + US + " по " + degT(o.a), width: o.N * lenA }));
    const n = Math.round(b.nW);
    if (b.closes)
      C.push({
        key: "joint",
        s: "ok",
        title: "Круг замыкается",
        text:
          nMod(n) +
          " по " +
          degT(b.alpha) +
          " в замках — колонна Ø " +
          mmT(2 * b.R, 1) +
          " по углам, Ø " +
          mmT(2 * b.Rface, 1) +
          " по граням.",
        acts: [],
      });
    else if (b.ringWhy === "few")
      C.push({
        key: "joint",
        s: "crit",
        title: "Мало кабинетов — круг не замыкается, разрыв " + mmT(b.gap),
        text:
          "Чтобы " +
          nMod(n) +
          " замкнулись в круг, нужно " +
          degT(b.aNeed) +
          " в замках, а можно до " +
          degT(b.aMax) +
          ". Замкнуть можно так:",
        acts: optActs(),
      });
    else if (b.ringWhy === "step")
      C.push({
        key: "joint",
        s: "crit",
        title: "Круг не замыкается — разрыв " + mmT(b.gap),
        text:
          "На " +
          nMod(n) +
          " нужно " +
          degT(b.aNeed, 2) +
          " в замках, а замки ставятся шагом " +
          degT(b.step) +
          ": при " +
          degT(b.alpha) +
          " останется разрыв. Замкнуть можно так:",
        acts: optActs(),
      });
    else
      C.push({
        key: "joint",
        s: "crit",
        title: "Кабинетов больше, чем нужно на круг",
        text:
          "Даже при " +
          degT(b.step) +
          " в замках круг замыкается на " +
          nMod(b.nUse) +
          ", а в экране " +
          nMod(n) +
          ". Замкнуть можно так:",
        acts: optActs(),
      });
  }
  if (!b.ring && !b.rigid && b.theta >= TAU - 1e-6)
    C.push({
      key: "ring",
      s: "info",
      title: "При 360° это уже колонна",
      text: "Экран замкнулся в кольцо Ø " + mmT(b.L / PI, 1) + ".",
      acts: [
        {
          label: "Перейти в «Колонна»",
          apply: () => {
            bstate.shape = "ring";
            bstate.dirRing = bstate.dirArc;
          },
        },
      ],
    });
}

// ---------- поля под чертежом ----------
const ICO = {
  angle:
    '<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8.4 19 A18 18 0 0 1 39.6 19" stroke-width="3" opacity=".55"/><path d="M24 28 L8.4 19 M24 28 L39.6 19" opacity=".6"/><path class="hi" d="M17.9 24.5 A7 7 0 0 1 30.1 24.5" stroke-width="2.4"/></svg>',
  radius:
    '<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8.4 19 A18 18 0 0 1 39.6 19" stroke-width="3" opacity=".55"/><path class="hi" d="M24 28 L39.6 19" stroke-width="2.4"/><circle class="hif" cx="24" cy="28" r="2" stroke="none"/></svg>',
  chord:
    '<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8.4 19 A18 18 0 0 1 39.6 19" stroke-width="3" opacity=".55"/><path class="hi" d="M8.4 21 H39.6" stroke-width="2.4"/><path class="hi" d="M8.4 18v6M39.6 18v6" stroke-width="1.5"/></svg>',
  depth:
    '<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8.4 19 A18 18 0 0 1 39.6 19" stroke-width="3" opacity=".55"/><path d="M8.4 19 H39.6" stroke-dasharray="2 2" opacity=".7"/><path class="hi" d="M24 19 V10" stroke-width="2.4"/><path class="hi" d="M21 10 h6" stroke-width="1.5"/></svg>',
  diam: '<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="24" cy="16" r="12" stroke-width="3" opacity=".55"/><path class="hi" d="M12 16 H36" stroke-width="2.4"/></svg>',
  circ: '<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="1.5"><circle class="hi" cx="24" cy="16" r="12" stroke-width="3.2"/></svg>',
  count:
    '<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="24" cy="16" r="12" stroke-width="3" opacity=".55"/><path class="hi" stroke-width="2.4" d="M24 1.5v5M24 25.5v5M9.5 16h5M33.5 16h5M13.7 5.7l3.5 3.5M30.8 22.8l3.5 3.5M34.3 5.7l-3.5 3.5M17.2 22.8l-3.5 3.5"/></svg>',
  rring:
    '<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="24" cy="16" r="12" stroke-width="3" opacity=".55"/><path class="hi" d="M24 16 L32.5 7.5" stroke-width="2.4"/><circle class="hif" cx="24" cy="16" r="2" stroke="none"/></svg>',
  joint:
    '<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 22 L24 14 L44 22" stroke-width="4" opacity=".55"/><path d="M24 14 L44 14" stroke-dasharray="2 2" opacity=".7"/><path class="hi" d="M36 14 A12 12 0 0 1 35.1 18.5" stroke-width="2.4"/><circle class="hif" cx="24" cy="14" r="2.4" stroke="none"/></svg>',
  poly: '<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M24 4 L33.5 7.9 L37.4 17.4 L33.5 26.9 L24 30.8 L14.5 26.9 L10.6 17.4 L14.5 7.9 Z" stroke-width="3" opacity=".55"/><path class="hi" d="M10.6 17.4 H37.4" stroke-width="2.4"/></svg>',
  pcount:
    '<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M24 4 L33.5 7.9 L37.4 17.4 L33.5 26.9 L24 30.8 L14.5 26.9 L10.6 17.4 L14.5 7.9 Z" stroke-width="3" opacity=".55"/><g class="hif" stroke="none"><circle cx="24" cy="4" r="2"/><circle cx="33.5" cy="7.9" r="2"/><circle cx="37.4" cy="17.4" r="2"/><circle cx="33.5" cy="26.9" r="2"/><circle cx="24" cy="30.8" r="2"/><circle cx="14.5" cy="26.9" r="2"/><circle cx="10.6" cy="17.4" r="2"/><circle cx="14.5" cy="7.9" r="2"/></g></svg>',
};
const NOTE_ANGLE = "Какую часть круга занимает экран: 90° — четверть, 180° — полукруг, 360° — кольцо.";
const NOTE_RING = "Ширина экрана подстроится под целое число — нажмите Enter.";
const TILES = {
  "soft-arc": [
    { k: "angle", title: "Угол дуги", unit: "°", ico: "angle", note: NOTE_ANGLE },
    {
      k: "radius",
      title: "Радиус",
      unit: "мм",
      ico: "radius",
      note: "Расстояние от центра круга до экрана. Чем меньше радиус, тем круче изгиб.",
    },
    {
      k: "chord",
      title: "Хорда",
      unit: "мм",
      ico: "chord",
      note: "Расстояние между краями экрана по прямой — сколько места он займёт вдоль стены.",
    },
    {
      k: "depth",
      title: "Прогиб",
      unit: "мм",
      ico: "depth",
      note: "На сколько середина экрана отходит от линии краёв — нужная глубина.",
    },
  ],
  "soft-ring": [
    { k: "diam", title: "Диаметр", unit: "мм", ico: "diam", note: "" },
    {
      k: "circ",
      title: "Длина по кругу",
      unit: "мм",
      ico: "circ",
      note: "Это ширина экрана — развёртка на один оборот.",
    },
    { k: "count", title: "Сколько по кругу", unit: "шт", ico: "count", note: NOTE_RING },
    { k: "radius", title: "Радиус", unit: "мм", ico: "rring", note: "От центра колонны до светодиодов." },
  ],
  "rigid-arc": [
    {
      k: "alpha",
      title: "Угол в замках",
      unit: "°",
      ico: "joint",
      note: "Поворот между соседними кабинетами. Ставится шагом 2,5°.",
    },
    { k: "angle", title: "Угол дуги", unit: "°", ico: "angle", note: NOTE_ANGLE },
    { k: "radius", title: "Радиус", unit: "мм", ico: "radius", note: "От центра круга до стыков кабинетов." },
    {
      k: "chord",
      title: "Хорда",
      unit: "мм",
      ico: "chord",
      note: "Между краями экрана по прямой — сколько места вдоль стены.",
    },
    { k: "depth", title: "Прогиб", unit: "мм", ico: "depth", note: "На сколько середина отходит от линии краёв." },
  ],
  "rigid-ring": [
    {
      k: "alpha",
      title: "Угол в замках",
      unit: "°",
      ico: "joint",
      note: "Колонна замыкается, только если 360° делится на этот угол.",
    },
    { k: "diam", title: "Диаметр", unit: "мм", ico: "poly", note: "" },
    {
      k: "count",
      title: "Кабинетов по кругу",
      unit: "шт",
      ico: "pcount",
      note: "Это ширина экрана в кабинетах. " + NOTE_RING,
    },
    { k: "radius", title: "Радиус", unit: "мм", ico: "rring", note: "От центра колонны до стыков кабинетов." },
  ],
};
const tilesKeyOf = (b) => (b.rigid ? "rigid" : "soft") + "-" + (b.ring ? "ring" : "arc");
const snapNote = {};
function snapMsg(k, msg) {
  snapNote[k] = msg || "";
}

// Новая ширина экрана (мм) — пересчитывается весь калькулятор
function setScreenWidth(w) {
  const r = lastResult;
  if (!r || !(w > 0)) return;
  GROUPS.mm.inputs[0].value = String(Math.round(w * 1000) / 1000);
  GROUPS.mm.inputs[1].value = String(r.H);
  setSource("mm");
  notice = "";
  calculate();
}
// Колонна из гнущихся: число по кругу → ширина экрана
function softRingTo(nExact, k) {
  const b = BD,
    n = Math.max(2, Math.round(nExact));
  snapMsg(
    k,
    Math.abs(nExact - n) > 0.005 ? "ровно не выйдет — взято " + nMod(n) + ", Ø " + mmT(ringDiam(b, n), 1) : "",
  );
  setScreenWidth(n * b.lenA);
  return null;
}
// Колонна из жёстких: ближайший вариант, который замыкается
function rigidRingTo(v, get, k) {
  const b = BD,
    opts = closeOpts(b);
  if (!opts.length) return "С такими замками колонна не замыкается.";
  let best = opts[0];
  opts.forEach((o) => {
    if (Math.abs(get(o) - v) < Math.abs(get(best) - v)) best = o;
  });
  const unit = k === "count" ? nMod(best.N) : mmT(get(best), 1);
  snapMsg(
    k,
    Math.abs(get(best) - v) > (k === "count" ? 1e-6 : 1)
      ? "ровно не собрать — взято " + unit + " (" + best.N + " " + US + " по " + degT(best.a) + ")"
      : "",
  );
  setScreenWidth(best.N * b.lenA);
  return null;
}
// Жёсткая дуга: угол в замках под нужный параметр, с округлением до шага
function rigidArcTo(k, v, get, increasing, name) {
  const b = BD,
    L = b.L,
    lenA = b.lenA;
  if (!(v >= 0)) return name + " не может быть отрицательным.";
  const aCap = Math.min(b.aMax, 360 / Math.max(b.nW, 1e-9));
  const f = (a) => get(rigidArcGeom(L, lenA, a));
  const v0 = f(0),
    vMax = f(aCap),
    lo = Math.min(v0, vMax),
    hi = Math.max(v0, vMax);
  if (v < lo - 0.5 || v > hi + 0.5) {
    if (k === "chord")
      return v > L + 0.5
        ? "Хорда не больше ширины (" + mmT(L) + ")."
        : "Круче замки не дают: хорда не меньше " + mmT(vMax) + " (при " + degT(aCap) + ").";
    if (k === "depth") return "Круче замки не дают: прогиб не больше " + mmT(vMax) + " (при " + degT(aCap) + ").";
    return "При " + nMod(b.nW) + " дуга не больше " + degT(vMax) + " (при " + degT(aCap) + " в замках).";
  }
  let a0 = 0,
    a1 = aCap;
  for (let i = 0; i < 60; i++) {
    const m = (a0 + a1) / 2;
    f(m) < v === increasing ? (a0 = m) : (a1 = m);
  }
  const a = snapA(b, (a0 + a1) / 2);
  bstate.alpha = a;
  const got = f(a);
  snapMsg(
    k,
    Math.abs(got - v) > (k === "angle" ? 0.05 : 1)
      ? "точно не выйдет — ближайшее " + (k === "angle" ? degT(got) : mmT(got)) + " при " + degT(a) + " в замках"
      : "",
  );
  return null;
}
// ввод в любое поле; возвращает текст ошибки или null
const SETTERS = {
  "soft-arc": {
    angle: (v) => {
      if (!(v >= 0 && v <= 360)) return "Угол — от 0 до 360°.";
      bstate.angle = v;
      return null;
    },
    radius: (v) => {
      const L = BD.L;
      if (!(v > 0)) return "Радиус должен быть больше нуля.";
      const th = L / v;
      if (th > TAU * (1 + 1e-9))
        return "При ширине " + mmT(L) + " радиус не меньше " + mmT(L / TAU, 1) + " — иначе экран замкнётся раньше.";
      bstate.angle = (th * 180) / PI;
      return null;
    },
    chord: (v) => {
      const L = BD.L;
      if (!(v >= 0)) return "Хорда не может быть отрицательной.";
      if (v > L + 0.5) return "Хорда не больше ширины по дуге (" + mmT(L) + ").";
      if (v >= L - 0.01) {
        bstate.angle = 0;
        return null;
      }
      bstate.angle = (2 * sincInv(v / L) * 180) / PI;
      return null;
    },
    depth: (v) => {
      const L = BD.L;
      if (!(v >= 0)) return "Прогиб не может быть отрицательным.";
      if (v / L > KMAX) return "При ширине " + mmT(L) + " прогиб не больше " + mmT(KMAX * L) + ".";
      if (v < 0.01) {
        bstate.angle = 0;
        return null;
      }
      bstate.angle = (2 * sagInv(v / L) * 180) / PI;
      return null;
    },
  },
  "soft-ring": {
    diam: (v) => {
      if (!(v > 0)) return "Диаметр должен быть больше нуля.";
      const R = rFromDRef(v, bstate, bstate.dirRing, BD.t);
      if (!(R > 0)) return "Толщина больше радиуса — экран не поместится.";
      return softRingTo((TAU * R) / BD.lenA, "diam");
    },
    circ: (v) => {
      if (!(v > 0)) return "Длина должна быть больше нуля.";
      return softRingTo(v / BD.lenA, "circ");
    },
    count: (v) => {
      if (!(v >= 2)) return "Нужно хотя бы 2.";
      return softRingTo(v, "count");
    },
    radius: (v) => {
      if (!(v > 0)) return "Радиус должен быть больше нуля.";
      return softRingTo((TAU * v) / BD.lenA, "radius");
    },
  },
  "rigid-arc": {
    alpha: (v) => {
      const b = BD;
      if (!(v >= 0)) return "Угол не может быть отрицательным.";
      if (v > b.aMax + 1e-9) return "Замки дают до " + degT(b.aMax) + ".";
      const a = snapA(b, v);
      bstate.alpha = a;
      snapMsg("alpha", Math.abs(a - v) > 1e-6 ? "замки ставятся шагом " + degT(b.step) + " — взято " + degT(a) : "");
      return null;
    },
    angle: (v) => rigidArcTo("angle", v, (g) => (g.theta * 180) / PI, true, "Угол дуги"),
    radius: (v) => {
      const b = BD;
      if (!(v > 0)) return "Радиус должен быть больше нуля.";
      if (v < b.lenA / 2) return "Радиус не меньше " + mmT(b.lenA / 2) + ".";
      const aEx = (2 * Math.asin(b.lenA / (2 * v)) * 180) / PI;
      if (aEx > b.aMax + 1e-6)
        return (
          "Так круто нельзя: нужно " +
          degT(aEx) +
          " в замках, а можно до " +
          degT(b.aMax) +
          ". Самый маленький радиус — " +
          mmT(rigidR(b.lenA, b.aMax)) +
          "."
        );
      const a = snapA(b, aEx);
      bstate.alpha = a;
      snapMsg(
        "radius",
        Math.abs(rigidR(b.lenA, a) - v) > 1
          ? a > 0
            ? "точно не выйдет — ближайшее R " + mmT(rigidR(b.lenA, a)) + " при " + degT(a)
            : "ближайшее — ровный экран (0°)"
          : "",
      );
      return null;
    },
    chord: (v) => rigidArcTo("chord", v, (g) => g.chord, false, "Хорда"),
    depth: (v) => rigidArcTo("depth", v, (g) => g.depth, true, "Прогиб"),
  },
  "rigid-ring": {
    alpha: (v) => {
      const b = BD;
      if (!(v > 0)) return "Угол должен быть больше нуля.";
      if (v > b.aMax + 1e-9) return "Замки дают до " + degT(b.aMax) + ".";
      let a = snapA(b, v);
      if (a < b.step) a = b.step;
      const N = 360 / a;
      if (Math.abs(N - Math.round(N)) > 1e-6)
        return (
          "При " +
          degT(a) +
          " круг не замыкается: 360° ÷ " +
          degT(a) +
          " = " +
          nf(N, 1) +
          ". Замыкают: " +
          closeOpts(b)
            .map((o) => degT(o.a))
            .join(", ") +
          "."
        );
      snapMsg("alpha", Math.abs(a - v) > 1e-6 ? "замки ставятся шагом " + degT(b.step) + " — взято " + degT(a) : "");
      setScreenWidth(Math.round(N) * b.lenA);
      return null;
    },
    diam: (v) => rigidRingTo(v, (o) => o.D, "diam"),
    count: (v) => {
      if (!(v >= 3)) return "Нужно хотя бы 3 кабинета.";
      return rigidRingTo(v, (o) => o.N, "count");
    },
    radius: (v) => {
      if (!(v > 0)) return "Радиус должен быть больше нуля.";
      return rigidRingTo(v, (o) => o.R, "radius");
    },
  },
};
function tileValue(k, b) {
  if (b.error) return "";
  switch (k) {
    case "alpha":
      return inStr(b.alpha, 1);
    case "angle":
      return inStr((b.theta * 180) / PI, 1);
    case "radius":
      return b.flat ? "" : inStr(b.R, 1);
    case "chord":
      return inStr(b.chord, 0);
    case "depth":
      return inStr(b.depth, 0);
    case "diam":
      return inStr(b.Dref, 1);
    case "circ":
      return inStr(b.L, 1);
    case "count":
      return inStr(b.nW, 2);
  }
  return "";
}
function tileExtra(k, b) {
  if (b.error) return ["", false];
  if (snapNote[k]) return [snapNote[k], true];
  if (b.rigid) {
    if (!b.ring)
      switch (k) {
        case "alpha":
          return ["шаг " + degT(b.step) + ", максимум " + degT(b.aMax), false];
        case "angle":
          return [b.flat ? "ровный экран" : "= " + nMod(b.nW) + " × " + degT(b.alpha), b.theta > TAU + 1e-6];
        case "radius":
          return [b.flat ? "∞ — экран ровный" : "до середины кабинета " + mmT(b.Rface), false];
        case "chord":
          return ["по дуге " + mmT(b.L), false];
        case "depth":
          return ["", false];
      }
    switch (k) {
      case "alpha":
        return [
          b.closes
            ? "360° ÷ " + degT(b.alpha) + " = " + b.nUse + " " + US
            : "нужно " + degT(b.aNeed, 2) + " — не замыкается",
          !b.closes,
        ];
      case "diam":
        return ["по углам; по граням Ø " + mmT(2 * b.Rface, 1), false];
      case "count":
        return [b.closes ? "круг замыкается" : b.gap > 0 ? "разрыв " + mmT(b.gap) : "лишние кабинеты", !b.closes];
      case "radius":
        return ["до середины кабинета " + mmT(b.Rface), false];
    }
  }
  if (!b.ring)
    switch (k) {
      case "angle":
        return [
          b.flat ? "плоский экран" : degT(b.degPerMod) + " на " + UW[0] + ", можно до " + degT(b.degMax),
          b.bend === "crit",
        ];
      case "radius":
        return [
          b.flat
            ? "∞ — экран плоский"
            : "минимум " + mmT(b.Rmin, 1) + (b.frameR != null ? " · каркас " + mmT(b.frameR) : ""),
          b.bend === "crit",
        ];
      case "chord":
        return ["по дуге " + mmT(b.L), false];
      case "depth":
        return ["", false];
    }
  switch (k) {
    case "diam":
      return [
        b.t > 0
          ? bstate.ringRef === "screen"
            ? (b.dir === "convex" ? "колонна" : "стена") + " Ø " + mmT(2 * b.frameR, 1)
            : "экран Ø " + mmT(2 * b.R, 1)
          : "",
        false,
      ];
    case "circ":
      return ["= " + nMod(b.nW) + " по " + b.lenA + " мм", false];
    case "count":
      return ["ровно — без щели", false];
    case "radius":
      return ["минимум " + mmT(b.Rmin, 1), b.bend === "crit"];
  }
  return ["", false];
}
let tilesKey = null,
  hlKey = null;
function buildTiles(key) {
  const box = $("tiles");
  box.textContent = "";
  Object.keys(snapNote).forEach((k) => {
    snapNote[k] = "";
  });
  const commit = key.endsWith("ring"); // колонна меняет ширину экрана — применяем по Enter
  TILES[key].forEach((d) => {
    const el = document.createElement("div");
    el.className = "tile";
    el.dataset.k = d.k;
    el.innerHTML =
      '<div class="th">' +
      ICO[d.ico] +
      '<span class="tt" id="tl-' +
      d.k +
      '">' +
      d.title +
      "</span></div>" +
      '<div class="unit"><input type="text" inputmode="decimal" id="t-' +
      d.k +
      '" aria-labelledby="tl-' +
      d.k +
      '" aria-describedby="tn-' +
      d.k +
      '"><span>' +
      d.unit +
      "</span></div>" +
      '<p class="tx" id="x-' +
      d.k +
      '"></p><p class="tn" id="tn-' +
      d.k +
      '">' +
      d.note +
      '</p><p class="terr" id="e-' +
      d.k +
      '" hidden></p>';
    box.append(el);
    const inp = el.querySelector("input"),
      err = el.querySelector(".terr");
    const apply = () => {
      const v = parseNum(inp.value);
      snapMsg(d.k, "");
      const msg = Number.isFinite(v) ? SETTERS[key][d.k](v) : "Введите число.";
      err.textContent = msg || "";
      err.hidden = !msg;
      inp.setAttribute("aria-invalid", msg ? "true" : "false");
      if (!commit && !msg) refreshBend();
    };
    if (commit) {
      inp.addEventListener("input", () => {
        err.hidden = true;
        inp.setAttribute("aria-invalid", "false");
      });
      inp.addEventListener("change", apply);
    } else inp.addEventListener("input", apply);
    inp.addEventListener("blur", () => {
      if (!commit) {
        err.hidden = true;
        inp.setAttribute("aria-invalid", "false");
        snapMsg(d.k, "");
        if (BD) updateTiles(BD);
      }
    });
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") inp.blur();
    });
    el.addEventListener("pointerenter", () => setHL(d.k));
    el.addEventListener("pointerleave", () => {
      if (!el.contains(document.activeElement)) setHL(null);
    });
    el.addEventListener("focusin", () => setHL(d.k));
    el.addEventListener("focusout", () => setHL(null));
  });
  tilesKey = key;
}
function updateTiles(b) {
  const act = document.activeElement;
  TILES[tilesKey].forEach((d) => {
    const inp = document.getElementById("t-" + d.k);
    if (!inp) return;
    if (inp !== act) inp.value = tileValue(d.k, b);
    inp.placeholder = d.k === "radius" && b.flat ? "∞" : "";
    inp.disabled = !!b.error;
    const [x, bad] = tileExtra(d.k, b);
    const xe = document.getElementById("x-" + d.k);
    xe.textContent = x;
    xe.classList.toggle("bad", !!bad);
  });
  const dn = document.getElementById("tn-diam");
  if (dn)
    dn.textContent =
      bstate.ringRef === "screen"
        ? (b.rigid ? "По углам кабинетов (наибольший размер). " : "По светодиодам — как обычно пишут в заказе. ") +
          NOTE_RING
        : (b.dir === "convex" ? "Колонны (каркаса) под экраном. " : "Стены цилиндра. ") + NOTE_RING;
}
function setHL(k) {
  hlKey = k;
  document.querySelectorAll(".tile").forEach((t) => t.classList.toggle("on", t.dataset.k === k));
  applyHL();
}
function applyHL() {
  const svgT = $("top");
  if (hlKey) svgT.setAttribute("data-hl", hlKey);
  else svgT.removeAttribute("data-hl");
  svgT
    .querySelectorAll("[data-d]")
    .forEach((g) => g.classList.toggle("on", g.dataset.d === hlKey || (hlKey === "alpha" && g.dataset.d === "count")));
}

// ---------- ползунок ----------
let dragging = false,
  ringMax = 24,
  ringScaleD = 0;
const range = $("range");
const posCss = (p) => "calc(14px + (100% - 28px) * " + p.toFixed(4) + ")";
function pc(v, sp) {
  return clamp((v - sp.min) / (sp.max - sp.min), 0, 1);
}
function updateSlider(b) {
  const ring = b.ring,
    ticks = $("slTicks"),
    lim = $("slLimit");
  $("slLbl").textContent = b.rigid ? "Угол в замках между кабинетами" : ring ? "Модулей по кругу" : "Изгиб экрана";
  if (b.e.cab && !b.rigid && ring) $("slLbl").textContent = "Кабинетов по кругу";
  range.disabled = !!b.error;
  if (b.error) {
    range.style.setProperty("--track", "var(--line)");
    ticks.textContent = "";
    lim.hidden = true;
    $("slVal").textContent = "";
    return;
  }
  let sp,
    ticksArr = [],
    limTxt = null,
    limV = null,
    track;
  if (b.rigid) {
    sp = { min: ring ? b.step : 0, max: b.aMax };
    range.step = String(b.step);
    if (ring) {
      const stops = [],
        half = b.step / 2;
      for (let a = b.step; a <= b.aMax + 1e-9; a += b.step) {
        const ok = Math.abs(360 / a - Math.round(360 / a)) < 1e-6,
          c = ok ? "var(--z-ok)" : "var(--z-crit)";
        stops.push(c + " " + (pc(a - half, sp) * 100).toFixed(2) + "% " + (pc(a + half, sp) * 100).toFixed(2) + "%");
        ticksArr.push([a, degT(a)]);
      }
      track = "linear-gradient(90deg, " + stops.join(", ") + ")";
      $("slVal").textContent =
        degT(b.alpha) + " · " + (b.closes ? nMod(b.nUse) + " · Ø " + mmT(b.Dref, 1) : "не замыкается");
    } else {
      const aOver = 360 / Math.max(b.nW, 1e-9),
        o = pc(Math.min(aOver, b.aMax + 1), sp) * 100;
      track =
        aOver < b.aMax
          ? "linear-gradient(90deg, var(--z-ok) 0 " + o + "%, var(--z-crit) " + o + "% 100%)"
          : "var(--z-ok)";
      for (let a = 0; a <= b.aMax + 1e-9; a += b.step) ticksArr.push([a, a === 0 ? "0° ровно" : degT(a)]);
      if (aOver < b.aMax) {
        limV = aOver;
        limTxt = "кольцо " + degT(aOver);
      }
      $("slVal").textContent = b.flat
        ? "0° — ровный экран"
        : degT(b.alpha) + " · дуга " + degT((b.theta * 180) / PI) + " · R " + mmT(b.R);
    }
  } else if (!ring) {
    sp = { min: 0, max: 360 };
    range.step = "1";
    const aCrit = ((b.L / b.Rmin) * 180) / PI,
      aWarn = ((b.L / b.Rsafe) * 180) / PI;
    const w = pc(Math.min(aWarn, 360), sp) * 100,
      c = pc(Math.min(aCrit, 360), sp) * 100;
    track =
      "linear-gradient(90deg, var(--z-ok) 0 " +
      w +
      "%, var(--z-warn) " +
      w +
      "% " +
      c +
      "%, var(--z-crit) " +
      c +
      "% 100%)";
    ticksArr =
      ticks.clientWidth < 420
        ? [
            [0, "0°"],
            [90, "90°"],
            [180, "180°"],
            [270, "270°"],
            [360, "360°"],
          ]
        : [
            [0, "плоский"],
            [90, "90°"],
            [180, "180° полукруг"],
            [270, "270°"],
            [360, "360° кольцо"],
          ];
    if (aCrit < 360) {
      limV = aCrit;
      limTxt = "предел " + degT(aCrit, 0);
    }
    $("slVal").textContent = b.flat ? "плоский" : degT((b.theta * 180) / PI) + " · R " + mmT(b.R);
  } else {
    if (!dragging) ringMax = Math.max(24, Math.ceil(Math.max(b.nW * 1.6, ((TAU * b.Rsafe) / b.lenA) * 2.5) / 4) * 4);
    sp = { min: 2, max: ringMax };
    range.step = "1";
    const nCrit = (TAU * b.Rmin) / b.lenA,
      nWarn = (TAU * b.Rsafe) / b.lenA;
    const c = pc(nCrit, sp) * 100,
      w = pc(nWarn, sp) * 100;
    track =
      "linear-gradient(90deg, var(--z-crit) 0 " +
      c +
      "%, var(--z-warn) " +
      c +
      "% " +
      w +
      "%, var(--z-ok) " +
      w +
      "% 100%)";
    const stepN = sp.max > 60 ? 20 : sp.max > 30 ? 10 : 5;
    ticksArr = [[sp.min, sp.min + " " + US]];
    for (let v = stepN; v < sp.max - stepN * 0.4; v += stepN) ticksArr.push([v, String(v)]);
    ticksArr.push([sp.max, sp.max + " " + US]);
    limV = nCrit;
    limTxt = "минимум " + Math.ceil(nCrit - 0.01) + " " + US;
    $("slVal").textContent = nMod(b.nW) + " · Ø " + mmT(b.Dref, 1);
  }
  range.min = sp.min;
  range.max = sp.max;
  if (!dragging) range.value = b.rigid ? b.alpha : ring ? b.nW : (b.theta * 180) / PI;
  range.style.setProperty("--track", track);
  ticks.textContent = "";
  const many = ticksArr.length > 5 && ticks.clientWidth < 420;
  ticksArr.forEach(([v, t], i) => {
    if (many && i % 2 === 1 && i !== ticksArr.length - 1) return;
    const s = document.createElement("span");
    s.textContent = t;
    s.style.left = posCss(pc(v, sp));
    if (i === 0) s.className = "first";
    if (i === ticksArr.length - 1) s.className = "last";
    ticks.append(s);
  });
  if (limTxt && limV > sp.min && limV < sp.max) {
    const p = pc(limV, sp);
    lim.hidden = false;
    lim.textContent = limTxt;
    lim.style.left = posCss(p);
    lim.className = "limit" + (p < 0.08 ? " edge-l" : p > 0.92 ? " edge-r" : "");
  } else lim.hidden = true;
}
// колонна: ползунок меняет ширину экрана — пока тянем, только показываем, при отпускании применяем
function ringWidthFromSlider(v) {
  const b = BD;
  if (b.rigid) {
    const a = Math.max(b.step, snapA(b, v));
    return Math.max(3, Math.floor(360 / a + 1e-9)) * b.lenA;
  }
  return Math.max(2, Math.round(v)) * b.lenA;
}
function previewRing(v) {
  const tmp = computeBend(Object.assign({}, lastResult, { W: ringWidthFromSlider(v) }));
  if (!tmp) return;
  drawTop(tmp);
  $("slVal").textContent = tmp.rigid
    ? degT(tmp.alpha) +
      " · " +
      nMod(Math.round(tmp.nW)) +
      (tmp.closes ? " · Ø " + mmT(tmp.Dref, 1) : " · не замыкается")
    : nMod(tmp.nW) + " · Ø " + mmT(tmp.Dref, 1);
}
range.addEventListener("pointerdown", () => {
  dragging = true;
});
range.addEventListener("input", () => {
  const b = BD;
  if (!b || b.error) return;
  const v = Number(range.value);
  Object.keys(snapNote).forEach((k) => {
    snapNote[k] = "";
  });
  if (b.ring) {
    previewRing(v);
    return;
  }
  if (b.rigid) bstate.alpha = snapA(b, v);
  else bstate.angle = Math.round(v);
  refreshBend();
});
range.addEventListener("change", () => {
  dragging = false;
  const b = BD;
  if (!b || b.error) return;
  if (b.ring) {
    const w = ringWidthFromSlider(Number(range.value));
    if (Math.abs(w - b.L) > 0.5) setScreenWidth(w);
    else refreshBend();
  } else refreshBend();
});
range.addEventListener("pointerup", () => {
  if (dragging && BD && !BD.ring) {
    dragging = false;
    refreshBend();
  }
});

// ---------- вердикт ----------
const ICON = {
  ok: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.2 3L13 4.5"/></svg>',
  warn: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M8 3v6"/><circle cx="8" cy="12.5" r=".7" fill="currentColor"/></svg>',
  crit: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>',
  info: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M8 7v6"/><circle cx="8" cy="3.8" r=".7" fill="currentColor"/></svg>',
};
const VERDICT = { ok: "Всё сходится", warn: "Проверьте", crit: "Есть проблема" };
function renderVerdict(b) {
  const box = $("verdict");
  box.dataset.s = b.status;
  box.textContent = "";
  const head = document.createElement("div");
  head.className = "vhead";
  const first = b.checks.find((c) => c.s === b.status && b.status !== "ok");
  head.innerHTML = '<span class="badge" data-s="' + b.status + '">' + ICON[b.status] + VERDICT[b.status] + "</span>";
  const tt = document.createElement("span");
  tt.className = "vtitle";
  const okTxt = b.rigid
    ? b.ring
      ? "Колонна замыкается, углы в замках в пределах"
      : "Углы в замках в пределах"
    : b.ring
      ? "Колонна собирается целиком, изгиб в пределах"
      : "Изгиб в пределах";
  tt.textContent = b.error ? b.error : first ? first.title : okTxt;
  head.append(tt);
  box.append(head);
  if (b.error) return;
  const ul = document.createElement("ul");
  ul.className = "checks";
  b.checks
    .slice()
    .sort((x, y) => RANK[y.s] - RANK[x.s] || (x.s === "info") - (y.s === "info"))
    .forEach((c) => {
      const li = document.createElement("li");
      li.className = "chk";
      li.dataset.s = c.s;
      li.innerHTML = '<span class="ico">' + ICON[c.s] + "</span>";
      const body = document.createElement("div");
      const bb = document.createElement("b");
      bb.textContent = c.title;
      const t = document.createElement("span");
      t.className = "t";
      t.textContent = " — " + c.text;
      body.append(bb, t);
      if (c.acts && c.acts.length) {
        const a = document.createElement("div");
        a.className = "acts";
        c.acts.forEach((act) => {
          const bt = document.createElement("button");
          bt.type = "button";
          bt.className = "chip";
          bt.textContent = act.label;
          bt.addEventListener("click", () => {
            if (act.width) setScreenWidth(act.width);
            else {
              act.apply();
              refreshBend();
            }
          });
          a.append(bt);
        });
        body.append(a);
      }
      li.append(body);
      ul.append(li);
    });
  box.append(ul);
}

// ---------- вид сверху ----------
function lbl(x, y, text, anchor = "middle") {
  const w = text.length * 7.3 + 10,
    h = 19;
  const x0 = anchor === "middle" ? x - w / 2 : anchor === "end" ? x - w : x;
  const tx = anchor === "middle" ? x : anchor === "end" ? x - 5 : x + 5;
  return (
    '<rect class="g-lblbg" x="' +
    x0.toFixed(1) +
    '" y="' +
    (y - h / 2).toFixed(1) +
    '" width="' +
    w.toFixed(1) +
    '" height="' +
    h +
    '" rx="4"/><text class="g-lbl" x="' +
    tx.toFixed(1) +
    '" y="' +
    (y + 4).toFixed(1) +
    '" text-anchor="' +
    anchor +
    '">' +
    esc(text) +
    "</text>"
  );
}
function critLbl(x, y, text) {
  const w = text.length * 7.3 + 12,
    h = 20;
  return (
    '<rect class="g-crit-bg" x="' +
    (x - w / 2).toFixed(1) +
    '" y="' +
    (y - h / 2).toFixed(1) +
    '" width="' +
    w.toFixed(1) +
    '" height="' +
    h +
    '" rx="10"/><text class="g-crit-t" x="' +
    x.toFixed(1) +
    '" y="' +
    (y + 4).toFixed(1) +
    '" text-anchor="middle">' +
    esc(text) +
    "</text>"
  );
}
const pathOf = (pts) => pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join("");
function niceStep(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / p;
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
}
function scaleBar(sc, W, H) {
  const sl = niceStep(110 / sc),
    slp = sl * sc,
    sy = H - 14,
    txt = sl >= 1000 ? nf(sl / 1000, 1) + " м" : nf(sl, 0) + " мм",
    sx = W - 14 - slp;
  return (
    '<g class="g-scale"><path d="M' +
    sx.toFixed(1) +
    " " +
    (sy - 4) +
    "v8M" +
    sx.toFixed(1) +
    " " +
    sy +
    "h" +
    slp.toFixed(1) +
    "M" +
    (sx + slp).toFixed(1) +
    " " +
    (sy - 4) +
    'v8"/></g><text class="g-lbl2" x="' +
    (sx - 6).toFixed(1) +
    '" y="' +
    (sy + 4) +
    '" text-anchor="end">' +
    txt +
    "</text>"
  );
}
function profile(b, over) {
  over = over || {};
  if (b.rigid) {
    const aDeg = over.alpha != null ? over.alpha : b.alpha;
    const lens = b.ring
      ? Array(over.alpha != null ? Math.round(360 / over.alpha) : b.nUse).fill(b.lenA)
      : lensFor(b.L, b.lenA);
    return profileRigid(b.lenA, lens, (aDeg * PI) / 180);
  }
  const R = over.R != null ? over.R : b.R;
  const L = over.L != null ? over.L : b.ring ? b.nUse * b.lenA : b.L;
  return profileSoft(b.lenA, R, L);
}
function ledNormals(pts, center, toCenter) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)],
      c = pts[Math.min(pts.length - 1, i + 1)];
    let nx = -(c[1] - a[1]),
      ny = c[0] - a[0];
    const l = Math.hypot(nx, ny) || 1;
    nx /= l;
    ny /= l;
    const dot = (center[0] - p[0]) * nx + (center[1] - p[1]) * ny;
    if (dot > 0 !== toCenter) {
      nx = -nx;
      ny = -ny;
    }
    return [nx, ny];
  });
}
function drawTop(b) {
  const svgT = $("top");
  const W = Math.max(280, svgT.clientWidth || 600);
  const H = Math.round(clamp(W * 0.62, 260, 430));
  svgT.setAttribute("viewBox", "0 0 " + W + " " + H);
  svgT.style.height = H + "px";
  let out =
    '<defs><pattern id="dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.9" class="g-grid"/></pattern></defs><rect width="' +
    W +
    '" height="' +
    H +
    '" fill="url(#dots)"/>';
  $("gapLegend").hidden = true;
  $("bodyTxt").textContent = b.e.cab ? "кабинеты" : "модули";
  if (b.error) {
    svgT.innerHTML =
      out +
      '<text class="g-msg" x="' +
      W / 2 +
      '" y="' +
      H / 2 +
      '" text-anchor="middle">Нет чертежа — укажите предел изгиба</text>';
    $("ghostLegend").hidden = true;
    return;
  }
  out += b.ring ? drawRingTop(b, W, H) : drawArcTop(b, W, H);
  svgT.innerHTML = out;
  applyHL();
}
function drawBody(Tp, center, toCenter, nArrows, seamCls) {
  const pts = Tp.pts.map(Tp.T),
    N = ledNormals(pts, center, toCenter);
  let o = '<path class="g-body" d="' + pathOf(pts) + '"/>';
  o +=
    '<path class="g-led" data-d="circ" d="' +
    pathOf(pts.map((p, i) => [p[0] + N[i][0] * 4.5, p[1] + N[i][1] * 4.5])) +
    '"/>';
  o += '<g class="g-seam seams" data-d="' + (seamCls || "count") + '">';
  pts.forEach((p, i) => {
    if (!Tp.seam[i]) return;
    const n = N[i];
    o +=
      '<line x1="' +
      (p[0] - n[0] * 7).toFixed(1) +
      '" y1="' +
      (p[1] - n[1] * 7).toFixed(1) +
      '" x2="' +
      (p[0] + n[0] * 7).toFixed(1) +
      '" y2="' +
      (p[1] + n[1] * 7).toFixed(1) +
      '"/>';
  });
  o += "</g>";
  for (let i = 0; i < nArrows; i++) {
    const idx = Math.round(((pts.length - 1) * (i + 0.5)) / nArrows),
      n = N[idx],
      p = pts[idx];
    const bx = p[0] + n[0] * 8.5,
      by = p[1] + n[1] * 8.5,
      tip = [bx + n[0] * 12, by + n[1] * 12],
      px = -n[1],
      py = n[0];
    o +=
      '<path class="g-arrow" d="M' +
      tip[0].toFixed(1) +
      " " +
      tip[1].toFixed(1) +
      "L" +
      (bx + px * 4.5).toFixed(1) +
      " " +
      (by + py * 4.5).toFixed(1) +
      "L" +
      (bx - px * 4.5).toFixed(1) +
      " " +
      (by - py * 4.5).toFixed(1) +
      'Z"/>';
  }
  return o;
}
function drawArcTop(b, W, H) {
  const L = b.L,
    pad = 26,
    concave = b.dir === "concave",
    s = concave ? 1 : -1;
  const pf = profile(b);
  const cref = b.flat ? 0 : pf.pts.reduce((m, p) => Math.max(m, p[1]), -Infinity);
  let bx0 = Infinity,
    bx1 = -Infinity,
    by1 = 0;
  pf.pts.forEach((p) => {
    bx0 = Math.min(bx0, p[0]);
    bx1 = Math.max(bx1, p[0]);
    by1 = Math.max(by1, cref - p[1]);
  });
  const bw = bx1 - bx0,
    bh = by1;
  const scFix = (0.84 * (W - 2 * pad)) / L;
  const scFit = Math.min((W - 2 * pad) / Math.max(bw, 1), (H - 2 * pad - 44) / Math.max(bh, 1));
  const sc = Math.max(scFix, Math.min(scFit, scFix * 3));
  const apexY = concave ? (H - bh * sc) / 2 : (H + bh * sc) / 2;
  const T = (p) => [W / 2 + p[0] * sc, apexY + s * (cref - p[1]) * sc];
  let o = "";
  let ghost = null;
  if (b.rigid) {
    if (b.nW * b.aMax <= 360 && b.alpha < b.aMax) ghost = profile(b, { alpha: b.aMax });
  } else if (L / b.Rmin < TAU) ghost = profile(b, { R: b.Rmin });
  $("ghostLegend").hidden = !ghost;
  $("ghostTxt").textContent = b.rigid ? "замки на максимуме (" + degT(b.aMax) + ")" : "самый крутой допустимый изгиб";
  if (ghost) {
    const gref = ghost.pts.reduce((m, p) => Math.max(m, p[1]), -Infinity);
    o +=
      '<path class="g-ghost" d="' +
      pathOf(ghost.pts.map((p) => [W / 2 + p[0] * sc, apexY + s * (gref - p[1]) * sc])) +
      '"/>';
  }
  if (b.flat) {
    const y = apexY,
      x0 = W / 2 - (L / 2) * sc,
      x1 = W / 2 + (L / 2) * sc;
    o += drawBody({ pts: pf.pts, seam: pf.seam, T }, [W / 2, y + 1e6], true, 3);
    o +=
      '<g class="bdim" data-d="chord"><path d="M' +
      x0.toFixed(1) +
      " " +
      (y + s * 30) +
      "H" +
      x1.toFixed(1) +
      '"/>' +
      lbl(W / 2, y + s * 30, "хорда " + nf(L, 0) + " = ширина") +
      "</g>";
    o += lbl(W / 2, y - s * 26, b.rigid ? "ровный экран — 0° в замках" : "плоский экран — R ∞");
    return o + scaleBar(sc, W, H);
  }
  const R = b.R,
    th = b.theta;
  const C = T([0, 0]),
    e0 = T(pf.pts[0]),
    e1 = T(pf.pts[pf.pts.length - 1]),
    apex = [W / 2, apexY];
  const cIn = C[1] > 4 && C[1] < H - 4 && R * sc < 4 * W;
  {
    let g =
      '<g class="bdim" data-d="radius"><path d="M' +
      C[0].toFixed(1) +
      " " +
      C[1].toFixed(1) +
      "L" +
      e0[0].toFixed(1) +
      " " +
      e0[1].toFixed(1) +
      "M" +
      C[0].toFixed(1) +
      " " +
      C[1].toFixed(1) +
      "L" +
      e1[0].toFixed(1) +
      " " +
      e1[1].toFixed(1) +
      '"/>';
    if (cIn) g += '<path class="ctr" d="M' + (C[0] - 6) + " " + C[1] + "h12M" + C[0] + " " + (C[1] - 6) + 'v12"/>';
    let tt = 0.5;
    if (!cIn) {
      const limY = concave ? H - 30 : 30;
      tt = clamp((limY - e0[1]) / (C[1] - e0[1]), 0.06, 0.5);
    }
    const lx = e0[0] + (C[0] - e0[0]) * tt,
      ly = e0[1] + (C[1] - e0[1]) * tt;
    const txt = "R " + nf(R, R < 1000 ? 1 : 0) + (cIn ? "" : " → центр");
    const anchor = lx - txt.length * 7.3 - 16 < 4 ? "start" : "end";
    g += lbl(anchor === "end" ? lx - 8 : lx + 8, ly, txt, anchor) + "</g>";
    o += g;
  }
  if (cIn) {
    const ar = 24,
      q0 = [C[0] + ar * Math.sin(-th / 2), C[1] - s * ar * Math.cos(-th / 2)],
      q1 = [C[0] + ar * Math.sin(th / 2), C[1] - s * ar * Math.cos(th / 2)];
    const ly = th <= PI * 0.8 ? [C[0], C[1] - s * 44] : [C[0] - 40, C[1] - s * 32];
    o +=
      '<g class="bdim" data-d="angle"><path class="solid" d="M' +
      q0[0].toFixed(1) +
      " " +
      q0[1].toFixed(1) +
      "A" +
      ar +
      " " +
      ar +
      " 0 " +
      (th > PI ? 1 : 0) +
      " " +
      (concave ? 1 : 0) +
      " " +
      q1[0].toFixed(1) +
      " " +
      q1[1].toFixed(1) +
      '"/>' +
      lbl(ly[0], ly[1], degT((th * 180) / PI)) +
      "</g>";
  } else {
    o += '<g class="bdim" data-d="angle">' + lbl(apex[0], apex[1] - s * 24, "дуга " + degT((th * 180) / PI)) + "</g>";
  }
  if (th < TAU - 1e-6) {
    const cy = (e0[1] + e1[1]) / 2,
      half = Math.abs(e1[0] - e0[0]) / 2;
    o +=
      '<g class="bdim" data-d="chord"><path d="M' +
      e0[0].toFixed(1) +
      " " +
      e0[1].toFixed(1) +
      "L" +
      e1[0].toFixed(1) +
      " " +
      e1[1].toFixed(1) +
      '"/>' +
      lbl(W / 2 + Math.max(70, half * 0.5), clamp(cy + s * 16, 12, H - 12), "хорда " + nf(b.chord, 0)) +
      "</g>";
    const cm = [W / 2, cy],
      dpx = Math.abs(apex[1] - cm[1]);
    if (dpx > 3) {
      const right = dpx >= 44;
      o +=
        '<g class="bdim" data-d="depth"><path class="solid" d="M' +
        cm[0] +
        " " +
        cm[1].toFixed(1) +
        "L" +
        apex[0] +
        " " +
        apex[1].toFixed(1) +
        '"/>' +
        lbl(apex[0] + (right ? 8 : -8), (apex[1] + cm[1]) / 2, "прогиб " + nf(b.depth, 0), right ? "start" : "end") +
        "</g>";
    }
  }
  o += drawBody({ pts: pf.pts, seam: pf.seam, T }, C, concave, 3, b.rigid ? "alpha" : "count");
  return o + scaleBar(sc, W, H);
}
function drawRingTop(b, W, H) {
  const pad = 30,
    R = b.R,
    concave = b.dir === "concave";
  const ghostR = b.rigid ? rigidR(b.lenA, b.aMax) : b.Rmin;
  if (!dragging || !ringScaleD) ringScaleD = Math.max(2 * R, 2 * ghostR) * 1.08;
  const sc = (Math.min(W, H) - 2 * pad - 40) / Math.max(ringScaleD, 2 * R * 1.02);
  const cx = W / 2,
    cy = H / 2 - 4;
  const T = (p) => [cx + p[0] * sc, cy + p[1] * sc]; // стык — вверху, зритель снизу
  $("ghostLegend").hidden = false;
  $("ghostTxt").textContent = b.rigid
    ? "самая узкая колонна (" + degT(b.aMax) + " в замках)"
    : "самый крутой допустимый изгиб";
  let o = "";
  if (b.rigid) {
    const gp = profile(b, { alpha: b.aMax });
    o += '<path class="g-ghost" d="' + pathOf(gp.pts.map(T)) + 'Z"/>';
  } else {
    const g = [];
    for (let i = 0; i <= 120; i++) g.push(T([b.Rmin * Math.sin((TAU * i) / 120), b.Rmin * Math.cos((TAU * i) / 120)]));
    o += '<path class="g-ghost" d="' + pathOf(g) + '"/>';
  }
  const xl = T([-R, 0]),
    xr = T([R, 0]);
  o +=
    '<g class="bdim" data-d="diam"><path d="M' +
    xl[0].toFixed(1) +
    " " +
    cy +
    "L" +
    xr[0].toFixed(1) +
    " " +
    cy +
    '"/>' +
    lbl(cx, cy - 14, "Ø " + nf(b.Dref, 1) + (bstate.ringRef === "core" && b.t > 0 ? " (колонна)" : "")) +
    "</g>";
  const pf = profile(b);
  let rp = T([R * Math.sin(PI * 0.25), R * Math.cos(PI * 0.25)]);
  if (b.rigid) {
    let best = null;
    pf.pts.forEach((p) => {
      const a = Math.atan2(p[0], p[1]);
      if (best === null || Math.abs(a - PI * 0.25) < Math.abs(best[0] - PI * 0.25)) best = [a, p];
    });
    rp = T(best[1]);
  }
  o +=
    '<g class="bdim" data-d="radius"><path d="M' +
    cx +
    " " +
    cy +
    "L" +
    rp[0].toFixed(1) +
    " " +
    rp[1].toFixed(1) +
    '"/><path class="ctr" d="M' +
    (cx - 6) +
    " " +
    cy +
    "h12M" +
    cx +
    " " +
    (cy - 6) +
    'v12"/>' +
    lbl(cx + (rp[0] - cx) * 0.45 - 10, cy + (rp[1] - cy) * 0.45 + 6, "R " + nf(R, 1), "end") +
    "</g>";
  const open = b.gap > 0;
  if (!open) {
    pf.pts.push(pf.pts[0]);
    pf.seam.push(true);
  }
  o += drawBody({ pts: pf.pts, seam: pf.seam, T }, [cx, cy], concave, 8, b.rigid ? "alpha" : "count");
  if (open) {
    const a = T(pf.pts[pf.pts.length - 1]),
      c = T(pf.pts[0]);
    o +=
      '<path class="g-gap" d="M' +
      a[0].toFixed(1) +
      " " +
      a[1].toFixed(1) +
      "L" +
      c[0].toFixed(1) +
      " " +
      c[1].toFixed(1) +
      '"/>';
    const lp = T([0, -R - 30 / sc]);
    o += critLbl(lp[0], Math.max(12, lp[1]), "разрыв " + nf(b.gap, 0) + " мм");
    $("gapLegend").hidden = false;
    $("gapTxt").textContent = "разрыв";
  }
  const by = Math.min(H - 34, cy + R * sc + 26);
  const cap = b.rigid
    ? b.closes
      ? nMod(b.nUse) + " по " + degT(b.alpha) + " — круг замыкается"
      : open
        ? nMod(b.nUse) + " по " + degT(b.alpha) + " + разрыв " + nf(b.gap, 0) + " мм"
        : "круг замкнулся, лишние " + US
    : nMod(b.nUse) + " по кругу — стык сходится";
  o += '<text class="g-lbl" x="' + cx + '" y="' + by + '" text-anchor="middle">' + esc(cap) + "</text>";
  return o + scaleBar(sc, W, H);
}

// ---------- левая колонка: форма, что гнётся, направление ----------
// Список модулей под выбранный тип экрана
function fillModules(kind) {
  const add = (parent, name, label) => {
    const m = typeof getMod === "function" && kind !== "soft" ? getMod(name) : MODULES[name];
    // В разделе кабинетов показываем разрешение всего кабинета 500×500 мм (2×2 модуля),
    // но внутреннее разрешение модуля оставляем неизменным для точных расчётов.
    const factor = kind === "std" || kind === "soft" ? 1 : 2;
    const rx = m.res[0] * factor,
      ry = m.res[1] * factor;
    parent.append(new Option(`${label || name}, ${rx}×${ry} px`, name));
  };
  const group = (label, names, lab) => {
    const og = document.createElement("optgroup");
    og.label = label;
    names.forEach((n) => add(og, n, lab && lab(n)));
    moduleSel.append(og);
  };
  moduleSel.innerHTML = "";
  if (kind === "std") STD_MODS.forEach((n) => add(moduleSel, n));
  else if (kind === "soft") {
    group("Гибкие модули · помещение", BMODS.filter((m) => m.env === "in").map(softName));
    group("Гибкие модули · улица", BMODS.filter((m) => m.env === "out").map(softName));
    group(
      "Свой гибкий модуль — свой предел изгиба",
      STD_MODS.map((n) => n + " · свой предел"),
      (n) => "как " + n.replace(" · свой предел", ""),
    );
  } else STD_MODS.filter((n) => fits500(MODULES[n])).forEach((n) => add(moduleSel, n));
}
function renderBendOpts() {
  const kind = bstate.kind;
  bstate.preset = derivePreset();
  document
    .querySelectorAll("#kindSeg button")
    .forEach((bt) => bt.setAttribute("aria-pressed", String(bt.dataset.v === kind)));
  $("modLblT").textContent = kind === "std" ? "Модуль" : kind === "soft" ? "Гибкий модуль" : "Модуль в кабинете";
  $("cabLbl").hidden = kind !== "std";
  $("lockBox").hidden = kind !== "lock";
  $("flexBox").hidden = kind !== "flexcab";
  document.querySelector(".selects").classList.toggle("one", kind === "soft");
  document
    .querySelectorAll("#lockSeg button")
    .forEach((bt) => bt.setAttribute("aria-pressed", String(bt.dataset.v === bstate.lock)));
  $("groupShape").hidden = kind === "std";
  if (kind === "std") {
    bstate.shape = "flat";
    return;
  }
  document
    .querySelectorAll("#shapeSeg button")
    .forEach((bt) => bt.setAttribute("aria-pressed", String(bt.dataset.v === bstate.shape)));
  const curved = bstate.shape !== "flat",
    ring = bstate.shape === "ring";
  const e = bstate.preset ? belemOf(getMod(moduleSel.value)) : null;
  let spec = "";
  if (!e) spec = "";
  else if (e.kind === "rigid")
    spec =
      "Кабинет 500×500 сам не гнётся: угол задают замки — до " +
      degT(e.aMax) +
      " между кабинетами, шаг " +
      degT(e.step) +
      ", в обе стороны.";
  else if (e.cab)
    spec = "Гнётся полотно кабинета: до " + degT(e.aDeg, 0) + " на кабинет, R ≥ " + mmT(e.rIn, 0) + ", в обе стороны.";
  else if (e.id !== "custom")
    spec =
      "По таблице производителя: внутрь R ≥ " +
      mmT(e.rIn, 1) +
      " (до " +
      degT(e.aIn, 0) +
      " на модуль), наружу R ≥ " +
      mmT(e.rOut, 1) +
      " (до " +
      degT(e.aOut, 0) +
      "). Гнётся по стороне 320 мм.";
  else spec = "Модуля нет в таблице — введите минимальные радиусы изгиба из паспорта.";
  $("bendSpec").textContent = spec;
  $("customBox").hidden = bstate.preset !== "custom";
  const act = document.activeElement;
  if ($("crIn") !== act) $("crIn").value = inStr(bstate.custom.rIn, 2);
  if ($("crOut") !== act) $("crOut").value = inStr(bstate.custom.rOut, 2);
  $("shapeNote").textContent = curved
    ? ring
      ? "Ширина экрана — длина по кругу: Ø = ширина ÷ π."
      : "Ширина экрана — длина по дуге, как если бы экран развернули."
    : "";
  $("bendOpts").hidden = !curved;
  if (!curved) return;
  const dir = ring ? bstate.dirRing : bstate.dirArc;
  const db = document.querySelectorAll("#dirSeg button");
  db[0].textContent = ring ? "Внутри цилиндра" : "Внутрь (вогнутый)";
  db[1].textContent = ring ? "Снаружи колонны" : "Наружу (выпуклый)";
  db.forEach((bt) => bt.setAttribute("aria-pressed", String(bt.dataset.v === dir)));
  $("dirHint").textContent =
    dir === "concave"
      ? ring
        ? "Экран на внутренней стене круглого зала, светодиоды к центру."
        : "Экран «обнимает» зрителя, края идут к нему."
      : ring
        ? "Экран обёрнут вокруг колонны, светодиоды смотрят наружу."
        : "Экран выгнут к зрителю, края уходят назад.";
  if ($("bMargin") !== act) $("bMargin").value = inStr(bstate.margin, 1);
  if ($("bThick") !== act) $("bThick").value = inStr(bstate.thick, 1);
  $("refField").hidden = !ring;
  document
    .querySelectorAll("#refSeg button")
    .forEach((bt) => bt.setAttribute("aria-pressed", String(bt.dataset.v === bstate.ringRef)));
}

// ---------- раздел «Изгиб экрана» ----------
function renderBend(r) {
  renderBendOpts();
  BD = r ? computeBend(r) : null;
  const sec = $("bendSec");
  if (!BD) {
    sec.hidden = true;
    return;
  }
  sec.hidden = false;
  const b = BD;
  $("bendH").textContent = b.ring ? "Колонна: изгиб и стык" : "Дуга: изгиб экрана";
  $("bendIntro").textContent = b.ring
    ? `Длина по кругу — это ширина экрана, ${mmT(b.L)}. Диаметр, число ${b.e.cab ? "кабинетов" : "модулей"} по кругу или радиус можно ввести ниже — ширина экрана подстроится под целое число.`
    : `Ширина ${mmT(b.L)} — длина по дуге. Двигайте ползунок или введите угол, радиус, хорду или прогиб — остальное пересчитается.`;
  const key = tilesKeyOf(b);
  if (tilesKey !== key) buildTiles(key);
  renderVerdict(b);
  updateTiles(b);
  updateSlider(b);
  drawTop(b);
}
// Изменился только изгиб — без пересчёта карт и портов
function refreshBend() {
  if (!lastResult) {
    renderBendOpts();
    return;
  }
  renderBend(lastResult);
  if (v3.view === "plan") drawScreen(lastResult);
  else draw3D(lastResult);
  renderSummary(lastResult);
}

// ---------- события ----------
document.querySelectorAll("#shapeSeg button").forEach((bt) =>
  bt.addEventListener("click", () => {
    if (bt.disabled || bstate.shape === bt.dataset.v) return;
    bstate.shape = bt.dataset.v;
    refreshBend();
    if (v3.view !== "plan") setView(v3.view); // наклон камеры под новую форму
  }),
);
// «Из чего экран»: меняет список модулей, кабинет и, если надо, округляет размер
function setKind(kind) {
  const prev = bstate.kind;
  if (prev === kind) return;
  const curMod = moduleSel.value,
    curCab = cabinetSel.value,
    cm = MODULES[curMod];
  if (prev === "std") bstate.lastStd = { mod: curMod, cab: curCab };
  else if (prev === "soft") bstate.lastSoft = curMod;
  else bstate.lastCabMod = curMod;
  // модуль того же шага, если он есть в новом списке
  const pitchOf = (name) => {
    const m = MODULES[name];
    if (m.soft && m.soft !== "custom") return BMODS.find((x) => x.id === m.soft).pitch;
    return PITCH_OF[m.base || name] || null;
  };
  const plain = cm.base || (cm.soft && cm.soft !== "custom" ? MOD_OF[pitchOf(curMod)] : curMod);
  let mod,
    cab = "";
  if (kind === "std") {
    mod = plain;
    cab =
      prev === "lock" || prev === "flexcab"
        ? BEND_CABINET
        : bstate.lastStd && bstate.lastStd.mod === mod
          ? bstate.lastStd.cab
          : "";
  } else if (kind === "soft") {
    const p = pitchOf(curMod),
      env = cm.soft && cm.soft !== "custom" ? BMODS.find((x) => x.id === cm.soft).env : "in";
    const same = p && (BMODS.find((x) => x.pitch === p && x.env === env) || BMODS.find((x) => x.pitch === p));
    mod = same ? softName(same) : bstate.lastSoft || softName(BMODS.find((x) => x.id === "in25"));
  } else {
    mod = fits500(MODULES[plain]) ? plain : bstate.lastCabMod || "DM 2.6";
    cab = BEND_CABINET;
  }
  bstate.kind = kind;
  if (kind === "std") bstate.shape = "flat";
  else if (prev === "std" && bstate.shape === "flat") bstate.shape = "arc";
  fillModules(kind);
  moduleSel.value = mod;
  syncOrientUI();
  if (mod !== curMod) wiring.mode = null;
  fillCabinets();
  cabinetSel.value = cab;
  const msgs = [];
  if (mod !== curMod) msgs.push("модуль " + mod);
  if (cab !== curCab) msgs.push(cab ? "кабинет " + cab : "без кабинета");
  if (lastResult) {
    const m = getMod(mod),
      stW = cab ? CABINETS[cab][0] : m.size[0],
      stH = cab ? CABINETS[cab][1] : m.size[1];
    const W = Math.max(1, Math.round(lastResult.W / stW)) * stW,
      H = Math.max(1, Math.round(lastResult.H / stH)) * stH;
    GROUPS.mm.inputs[0].value = String(W);
    GROUPS.mm.inputs[1].value = String(H);
    setSource("mm");
    if (Math.abs(W - lastResult.W) > 0.01 || Math.abs(H - lastResult.H) > 0.01)
      msgs.push("размер округлён до " + fmt(W) + " × " + fmt(H) + " мм");
  }
  notice = msgs.length ? "Тип «" + KIND_NAME[kind] + "»: " + msgs.join(", ") + "." : "";
  if (mod === "DM 2.6" && mod !== curMod) notice += " Для P3.91 выберите модуль DM 3.9.";
  calculate();
  if (v3.view !== "plan") setView(v3.view);
}
document.querySelectorAll("#kindSeg button").forEach((bt) => bt.addEventListener("click", () => setKind(bt.dataset.v)));
document.querySelectorAll("#lockSeg button").forEach((bt) =>
  bt.addEventListener("click", () => {
    bstate.lock = bt.dataset.v;
    refreshBend();
  }),
);
document.querySelectorAll("#dirSeg button").forEach((bt) =>
  bt.addEventListener("click", () => {
    if (bstate.shape === "ring") bstate.dirRing = bt.dataset.v;
    else bstate.dirArc = bt.dataset.v;
    refreshBend();
  }),
);
document.querySelectorAll("#refSeg button").forEach((bt) =>
  bt.addEventListener("click", () => {
    bstate.ringRef = bt.dataset.v;
    refreshBend();
  }),
);
for (const [id, set] of [
  [
    "crIn",
    (v) => {
      bstate.custom.rIn = v;
    },
  ],
  [
    "crOut",
    (v) => {
      bstate.custom.rOut = v;
    },
  ],
  [
    "bMargin",
    (v) => {
      bstate.margin = Number.isFinite(v) ? clamp(v, 0, 500) : 20;
    },
  ],
  [
    "bThick",
    (v) => {
      bstate.thick = Number.isFinite(v) ? Math.max(0, v) : 0;
    },
  ],
]) {
  const el = $(id);
  el.addEventListener("input", () => {
    const v = parseNum(el.value);
    set(Number.isFinite(v) && v >= 0 ? v : NaN);
    refreshBend();
  });
  el.addEventListener("keydown", (e) => {
    if (e.key === "Enter") el.blur();
  });
}
try {
  new ResizeObserver(() => {
    if (BD) {
      drawTop(BD);
      updateSlider(BD);
    }
  }).observe($("bendSec"));
} catch (e) {
  /* старый браузер */
}
