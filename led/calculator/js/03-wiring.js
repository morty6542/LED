// Приёмные карты и порты: сетка карт, раскладка по портам, правило прямоугольника
// Часть калькулятора LED-экранов. Файлы подключаются по порядку номеров и работают в общей области видимости.

// =====================================================================
//  Приёмные карты и порты: сетка карт, раскладка по портам, правило прямоугольника
// =====================================================================
// Цвета портов (красный не используем — он для перегруза)
const PORT_COLORS = [
  "#2563EB",
  "#EA580C",
  "#16A34A",
  "#DB2777",
  "#7C3AED",
  "#0D9488",
  "#CA8A04",
  "#0891B2",
  "#65A30D",
  "#4338CA",
  "#BE185D",
  "#92400E",
];
const portColor = (p) => PORT_COLORS[(p - 1) % PORT_COLORS.length];
let LIMIT = PIXELS_PER_PORT;
// Запас по порту: выше этой загрузки порт «на пределе» (жёлтый). С включённым запасом раскладка не грузит порт выше.
const RESERVE = 0.1;
const layoutLimit = () => (wiring.safe ? Math.floor(LIMIT * (1 - RESERVE)) : LIMIT);

const cardModelSel = $("cardModel");
for (const [name, per] of RECEIVING_CARDS) cardModelSel.add(new Option(`${name} — ${per} разъёмов HUB75`, name));
cardModelSel.value = RECEIVING_CARDS[RECEIVING_CARDS.length - 1][0];

// Режимы приёмной карты: сколько модулей карта берёт в ширину.
// В высоту — не больше разъёмов ÷ ширину (MRV412: 12/6/4/3, MRV416: 16/8/5/4), так считает VNNOX.
const CARD_MODES = [
  { id: "std", name: "Standard", w: 1 },
  { id: "sym", name: "Symmetrical", w: 2 },
  { id: "tri", name: "Triple outputs", w: 3 },
  { id: "quad", name: "Quadruple outputs", w: 4 },
];
const modeOf = (id) => CARD_MODES.find((m) => m.id === id) || CARD_MODES[0];

// assign — номер порта для каждой карты; mode — выбранный режим (null — подобрать самому)
const wiring = {
  key: null,
  assign: null,
  manual: false,
  snake: "h",
  brush: 0,
  sel: -1,
  side: "back",
  bits: 8,
  hubMap: {},
  safe: false,
  mapSide: "front",
  mode: null,
  modeUsed: null,
  grid: null,
  ports: null,
};

const perCardOf = (name) => (RECEIVING_CARDS.find((c) => c[0] === name) || [0, 16])[1];
const maxRowsOf = (per, mode) => Math.floor(per / mode.w);
const cardOf = (name) => {
  const c = RECEIVING_CARDS.find((x) => x[0] === name) || RECEIVING_CARDS[RECEIVING_CARDS.length - 1];
  return { name: c[0], per: c[1], maxW: c[2], maxH: c[3] };
};
// Сколько модулей карта берёт в высоту: по разъёмам и по пределу пикселей
const rowsLimitOf = (card, md, m) => Math.min(Math.floor(card.per / md.w), Math.floor(card.maxH / m.res[1]));
// total на части не больше maxPart, поровну, большие сначала: 10 по 4 → 4+3+3
function splitEven(total, maxPart) {
  const n = Math.ceil(total / maxPart),
    base = Math.floor(total / n),
    rem = total % n;
  return Array.from({ length: n }, (_, i) => base + (i < rem ? 1 : 0));
}
// n на g частей поровну: 5 на 2 → 3+2
function splitInto(n, g) {
  const base = Math.floor(n / g),
    rem = n % g;
  return Array.from({ length: g }, (_, i) => base + (i < rem ? 1 : 0));
}
// В каких режимах кабинет a×b модулей помещается на одну карту
const cabinetModes = (a, b, per) => CARD_MODES.filter((md) => a <= md.w && b <= maxRowsOf(per, md));

function buildCards(r, model, modeId) {
  const per = perCardOf(model),
    m = r.m;
  const colW = [],
    rowH = [];
  let blk;
  if (r.cab) {
    const a = Math.round(r.cab[0] / m.size[0]),
      b = Math.round(r.cab[1] / m.size[1]);
    for (let i = 0; i < r.cx; i++) colW.push(a * m.res[0]);
    for (let j = 0; j < r.cy; j++) rowH.push(b * m.res[1]);
    const card = cardOf(model);
    blk = { cab: true, a, b, fits: cabinetModes(a, b, per), pxW: a * m.res[0], pxH: b * m.res[1] };
    blk.pxOk = blk.pxW <= card.maxW && blk.pxH <= card.maxH;
  } else {
    const md = modeOf(modeId),
      card = cardOf(model);
    const lim = rowsLimitOf(card, md, m),
      maxH = Math.max(1, lim);
    const pxOk = lim >= 1 && Math.min(md.w, r.mx) * m.res[0] <= card.maxW;
    const cols = [];
    for (let x = 0; x < r.mx; x += md.w) cols.push(Math.min(md.w, r.mx - x));
    const rows = splitEven(r.my, maxH);
    cols.forEach((c) => colW.push(c * m.res[0]));
    rows.forEach((h) => rowH.push(h * m.res[1]));
    blk = { cab: false, mode: md, maxH, cols, rows, pxOk };
  }
  const colX = [0],
    rowY = [0];
  colW.forEach((w) => colX.push(colX[colX.length - 1] + w));
  rowH.forEach((h) => rowY.push(rowY[rowY.length - 1] + h));
  const cards = [];
  for (let j = 0; j < rowH.length; j++)
    for (let i = 0; i < colW.length; i++) cards.push({ c: i, r: j, x: colX[i], y: rowY[j], w: colW[i], h: rowH[j] });
  return { cols: colW.length, rows: rowH.length, colW, rowH, colX, rowY, cards, blk, per, model };
}
function shapeText(g) {
  if (g.blk.cab) return `${g.blk.a}×${g.blk.b}`;
  const main = `${g.blk.cols[0]}×${g.blk.rows[0]}`;
  const other = new Set();
  g.blk.cols.forEach((c) =>
    g.blk.rows.forEach((h) => {
      const t = `${c}×${h}`;
      if (t !== main) other.add(t);
    }),
  );
  return other.size ? `${main} (+ ${[...other].join(", ")})` : main;
}

// Для таблицы режимов: основная форма карты, остальные — мелко ниже
function shapeHtml(g) {
  const [main, rest] = shapeText(g).split(" (+ ");
  return rest ? `${main}<span class="sub">+ ${rest.slice(0, -1)}</span>` : main;
}

// Автораскладка как в VNNOX. Два способа, берём тот, где меньше портов (при равенстве — полосы):
//  1) полосы одинаковой толщины (k рядов карт, k делит число рядов),
//     каждая полоса — поровну на наименьшее число групп ≤ LIMIT;
//  2) ровные блоки (от 2×2 карт) + остаток справа/снизу, каждый остаток — один порт.
// По строкам — полосы из рядов, по столбцам — из столбцов.
function autoLayout(g, snake, limit) {
  const T = snake === "v";
  const A = T ? g.colW : g.rowH; // толщина полосы
  const B = T ? g.rowH : g.colW; // вдоль полосы
  const nA = A.length,
    nB = B.length;
  const pA = [0],
    pB = [0];
  A.forEach((v) => pA.push(pA[pA.length - 1] + v));
  B.forEach((v) => pB.push(pB[pB.length - 1] + v));
  const LIM = limit || layoutLimit();
  const fits = (a0, a1, b0, b1) => (pA[a1] - pA[a0]) * (pB[b1] - pB[b0]) <= LIM;

  // 1) полосы
  let best = null;
  for (let k = 1; k <= nA; k++) {
    if (nA % k) continue;
    const groups = [];
    let ok = true;
    for (let a0 = 0; a0 < nA && ok; a0 += k) {
      const a1 = a0 + k;
      let found = null;
      for (let gc = 1; gc <= nB && !found; gc++) {
        let s0 = 0,
          good = true;
        const gg = [];
        for (const size of splitInto(nB, gc)) {
          if (!fits(a0, a1, s0, s0 + size)) {
            good = false;
            break;
          }
          gg.push([s0, s0 + size]);
          s0 += size;
        }
        if (good) found = gg;
      }
      if (!found) {
        ok = false;
        break;
      }
      found.forEach(([b0, b1]) => groups.push({ a0, a1, b0, b1 }));
    }
    if (ok && (!best || groups.length < best.length)) best = groups;
  }

  // 2) блоки ka×kb с остатками
  for (let ka = 2; ka <= nA; ka++) {
    for (let kb = 2; kb <= nB; kb++) {
      if (ka === nA && kb === nB) continue;
      const fa = Math.floor(nA / ka) * ka,
        fb = Math.floor(nB / kb) * kb;
      const groups = [];
      let ok = true;
      for (let b0 = 0; b0 < fb && ok; b0 += kb)
        for (let a0 = 0; a0 < fa && ok; a0 += ka) {
          if (!fits(a0, a0 + ka, b0, b0 + kb)) ok = false;
          else groups.push({ a0, a1: a0 + ka, b0, b1: b0 + kb });
        }
      if (!ok) continue;
      if (fb < nB) {
        if (!fits(0, fa, fb, nB)) continue;
        groups.push({ a0: 0, a1: fa, b0: fb, b1: nB });
      }
      if (fa < nA) {
        if (!fits(fa, nA, 0, nB)) continue;
        groups.push({ a0: fa, a1: nA, b0: 0, b1: nB });
      }
      if (!best || groups.length < best.length) best = groups;
    }
  }

  const assign = new Array(g.cards.length).fill(0);
  if (!best) {
    g.cards.forEach((cd, i) => (assign[i] = i + 1));
    return assign;
  } // даже одна карта больше порта
  best.forEach((p, idx) => {
    for (let a = p.a0; a < p.a1; a++)
      for (let b = p.b0; b < p.b1; b++) {
        const row = T ? b : a,
          col = T ? a : b;
        assign[row * g.cols + col] = idx + 1;
      }
  });
  return assign;
}

// Сравнение режимов: карты и порты по каждому
function modeStats(r, model, snake) {
  return CARD_MODES.map((md) => {
    const g = buildCards(r, model, md.id);
    const ports = analyzePorts(g, autoLayout(g, snake), snake);
    const load = ports.reduce((m, p) => Math.max(m, p.load), 0);
    return {
      mode: md,
      g,
      cards: g.cards.length,
      ports: ports.length,
      load,
      over: ports.some((p) => p.over),
      big: !g.blk.pxOk,
    };
  });
}
// Режим по умолчанию: меньше карт, затем меньше портов
function bestModeOf(stats) {
  return stats
    .slice()
    .sort(
      (x, y) => x.big - y.big || x.over - y.over || x.cards - y.cards || x.ports - y.ports || x.mode.w - y.mode.w,
    )[0].mode.id;
}

// Порядок карт в цепочке порта: змейкой внутри его прямоугольника
function chainOrder(g, idx, snake) {
  const out = [];
  if (snake === "v") {
    const cols = [...new Set(idx.map((i) => g.cards[i].c))].sort((a, b) => a - b);
    cols.forEach((col, k) => {
      const l = idx.filter((i) => g.cards[i].c === col).sort((a, b) => g.cards[a].r - g.cards[b].r);
      if (k % 2) l.reverse();
      out.push(...l);
    });
  } else {
    const rows = [...new Set(idx.map((i) => g.cards[i].r))].sort((a, b) => a - b);
    rows.forEach((row, k) => {
      const l = idx.filter((i) => g.cards[i].r === row).sort((a, b) => g.cards[a].c - g.cards[b].c);
      if (k % 2) l.reverse();
      out.push(...l);
    });
  }
  return out;
}

// Номер разъёма JH для модуля (sx, sy), вид с лица экрана; 0 — разъёма нет.
// Строго подряд: столбец за столбцом, сверху вниз, без пропусков. Высота столбца — сколько
// рядов у этой карты (rows), но не больше ⌊разъёмов ÷ ширину режима⌋.
// Пример, MRV416 Symmetrical: 8 рядов → 1–8 | 9–16; 3 ряда → 1–3 | 4–6.
function hubIndex(per, modeW, sx, sy, rows) {
  const w = modeW || 1,
    cnt = Math.floor(per / w),
    h = Math.min(rows || cnt, cnt);
  const n = sx * h + sy + 1;
  return sx < w && sy < h && n <= per ? n : 0;
}
// Ширина режима карты: у блока без кабинета — выбранный режим (даже если крайний блок уже),
// у кабинета — наименьший режим, в который он помещается.
function modeWidthFor(modeId, mw) {
  const g = wiring.grid;
  if (g && g.blk.cab) return g.blk.fits.length ? g.blk.fits[0].w : mw;
  return modeId ? modeOf(modeId).w : mw;
}
// Ручная раскладка шлейфов хранится для «формы» блока: модель карты, ширина режима и размер блока.
// Так она действует на все карты с таким же блоком — как один файл RCFG на экран.
// Массив по модулям: индекс sx * mh + sy (вид с лица), значение — номер JH или 0.
const hubKey = (model, modeW, mw, mh) => `${model}|${modeW}|${mw}x${mh}`;
function defaultHubMap(model, modeW, mw, mh) {
  const per = cardOf(model).per,
    a = [];
  for (let sx = 0; sx < mw; sx++) for (let sy = 0; sy < mh; sy++) a.push(hubIndex(per, modeW, sx, sy, mh));
  return a;
}
function hubMapFor(model, modeW, mw, mh) {
  const own = wiring.hubMap[hubKey(model, modeW, mw, mh)];
  return own && own.length === mw * mh ? own : defaultHubMap(model, modeW, mw, mh);
}
function getExactHubLabel(cardModel, modeId, mw, mh, sx, sy) {
  const n = hubMapFor(cardModel, modeWidthFor(modeId, mw), mw, mh)[sx * mh + sy];
  return n ? "JH" + n : "";
}

function analyzePorts(g, assign, snake) {
  const map = new Map();
  g.cards.forEach((cd, i) => {
    const p = assign[i];
    if (!p) return;
    if (!map.has(p)) map.set(p, { port: p, idx: [] });
    map.get(p).idx.push(i);
  });
  const ports = [...map.values()].sort((a, b) => a.port - b.port);
  for (const P of ports) {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      sum = 0;
    for (const i of P.idx) {
      const c = g.cards[i];
      x0 = Math.min(x0, c.x);
      y0 = Math.min(y0, c.y);
      x1 = Math.max(x1, c.x + c.w);
      y1 = Math.max(y1, c.y + c.h);
      sum += c.w * c.h;
    }
    Object.assign(P, { x0, y0, x1, y1, bw: x1 - x0, bh: y1 - y0, area: (x1 - x0) * (y1 - y0), sum });
    P.load = P.area / LIMIT;
    P.over = P.area > LIMIT;
    P.near = !P.over && P.load > 1 - RESERVE + 1e-9;
    P.chain = chainOrder(g, P.idx, snake);
  }
  return ports;
}

// Пересчёт сетки карт и раскладки; вызывается из renderResult до подбора контроллеров
function wiringUpdate(r) {
  let modeId = null;
  wiring.stats = null;
  if (!r.cab) {
    wiring.stats = modeStats(r, cardModelSel.value, wiring.snake);
    modeId = wiring.mode || bestModeOf(wiring.stats);
  }
  wiring.modeUsed = modeId;
  const g = buildCards(r, cardModelSel.value, modeId);
  const key = [g.cols, g.rows, g.colW.join(","), g.rowH.join(","), wiring.snake].join("|");
  if (key !== wiring.key || !wiring.assign) {
    wiring.assign = autoLayout(g, wiring.snake);
    wiring.key = key;
    wiring.manual = false;
    wiring.sel = -1;
  }
  wiring.grid = g;
  wiring.ports = analyzePorts(g, wiring.assign, wiring.snake);
  r.portsNeed = wiring.ports.length;
  r.portsOver = wiring.ports.filter((p) => p.over);
  r.portsAuto = wiring.manual ? analyzePorts(g, autoLayout(g, wiring.snake), wiring.snake).length : r.portsNeed;
  r.portsForCtrl = r.portsOver.length ? Math.max(r.portsNeed, r.portsAuto) : r.portsNeed;
  r.cardsCount = g.cards.length;
  r.cardTooBig = !g.blk.pxOk;
  if (!(wiring.sel >= 0 && wiring.sel < g.cards.length))
    wiring.sel = wiring.ports.length ? wiring.ports[0].chain[0] : 0;
  const maxPort = wiring.ports.reduce((m, p) => Math.max(m, p.port), 0);
  if (wiring.brush > maxPort + 1) wiring.brush = 0;
}

function renderWiring(r) {
  const sec = $("wiring");
  sec.classList.toggle("has-result", !!r);
  if (!r) {
    $("cardView").hidden = true;
    $("wiremap").innerHTML = "";
    $("ptBody").innerHTML = "";
    $("palette").innerHTML = "";
    $("wVerdict").className = "wverdict";
    $("wVerdict").textContent = "";
    $("cardNote").textContent = "";
    $("modesBox").innerHTML = "";
    return;
  }
  const g = wiring.grid,
    ports = wiring.ports;
  renderModes(r, g);

  // итог
  const v = $("wVerdict");
  const pixelPorts = Math.ceil(r.pixels / LIMIT);
  const over = ports.filter((p) => p.over);
  v.innerHTML = "";
  const head = document.createElement("div");
  if (over.length) {
    v.className = "wverdict bad";
    const single = over.some((p) => p.idx.length === 1);
    head.innerHTML = "<b></b>";
    head.firstChild.textContent =
      (over.length === 1
        ? `Порт ${over[0].port} перегружен`
        : `Перегружены порты ${over.map((p) => p.port).join(", ")}`) + " — такой экран работать не будет.";
    v.append(head);
    over.slice(0, 4).forEach((p) => {
      const d = document.createElement("div");
      d.textContent =
        `Порт ${p.port}: прямоугольник ${fmt(p.bw)} × ${fmt(p.bh)} px = ${fmt(p.area)} px — ${Math.round(p.load * 100)} % от ${fmt(LIMIT)}.` +
        (p.area > p.sum ? ` Сами карты — ${fmt(p.sum)} px, но считается весь прямоугольник.` : "");
      v.append(d);
    });
    if (single) {
      const d = document.createElement("div");
      d.textContent = r.cab
        ? "Одна карта больше, чем держит порт: такой кабинет на одном порту не заработает."
        : "Одна карта больше, чем держит порт — уменьшите блок модулей на карту.";
      v.append(d);
    }
  } else {
    const near = ports.filter((p) => p.near);
    v.className = "wverdict " + (near.length ? "warn" : "ok");
    const mx = ports.reduce((a, p) => (p.load > a.load ? p : a), ports[0]);
    head.innerHTML = "<b></b>";
    head.firstChild.textContent = near.length
      ? `${fmt(ports.length)} ${plural(ports.length, ["порт", "порта", "портов"])} — работать будет, но без запаса: ${near.length === 1 ? "порт " + near[0].port + " загружен" : "порты " + near.map((p) => p.port).join(", ") + " загружены"} выше ${Math.round((1 - RESERVE) * 100)} % (максимум ${Math.round(mx.load * 100)} %).`
      : `${fmt(ports.length)} ${plural(ports.length, ["порт", "порта", "портов"])}, все в норме. Максимальная загрузка — ${Math.round(mx.load * 100)} % (порт ${mx.port}).` +
        (wiring.safe ? ` Разложено с запасом ${Math.round(RESERVE * 100)} %.` : "");
    v.append(head);
    if (near.length) {
      const d = document.createElement("div");
      d.append("На пределе любая мелочь — другое разрешение в конфиге, 10 бит, лишний модуль — перегрузит порт. ");
      if (!wiring.safe) {
        const alt = analyzePorts(g, autoLayout(g, wiring.snake, Math.floor(LIMIT * (1 - RESERVE))), wiring.snake);
        const altMax = alt.reduce((m, p) => Math.max(m, p.load), 0);
        if (alt.length && altMax <= 1 - RESERVE + 1e-9) {
          d.append(
            `С запасом ${Math.round(RESERVE * 100)} %: ${alt.length} ${plural(alt.length, ["порт", "порта", "портов"])}, максимум ${Math.round(altMax * 100)} %.`,
          );
          const bt = document.createElement("button");
          bt.type = "button";
          bt.className = "chip";
          bt.textContent = "Разложить с запасом";
          bt.addEventListener("click", () => setSafe(true));
          d.append(bt);
        } else
          d.append(
            "Запас не получить: одна карта сама грузит порт выше " +
              Math.round((1 - RESERVE) * 100) +
              " % — уменьшите блок карты (другой режим).",
          );
      } else
        d.append(
          "Даже с запасом одна карта грузит порт выше " +
            Math.round((1 - RESERVE) * 100) +
            " % — уменьшите блок карты (другой режим).",
        );
      v.append(d);
    }
    if (ports.length > pixelPorts) {
      const d = document.createElement("div");
      d.textContent = `По сумме пикселей хватило бы ${pixelPorts} ${plural(pixelPorts, ["порта", "портов", "портов"])}, но ${wiring.safe ? "с запасом и " : ""}по правилу прямоугольника нужно ${ports.length}.`;
      v.append(d);
    }
  }
  if (!g.blk.pxOk) {
    v.className = "wverdict bad";
    const c = cardOf(g.model),
      d = document.createElement("div");
    d.innerHTML = "<b></b>";
    d.firstChild.textContent = g.blk.cab
      ? `Кабинет ${fmt(g.blk.pxW)}×${fmt(g.blk.pxH)} px больше, чем тянет одна ${g.model} (${c.maxW}×${c.maxH} px): нужна карта мощнее или две карты на кабинет.`
      : `Карта ${fmt(g.colW[0])}×${fmt(g.rowH[0])} px больше предела ${g.model} (${c.maxW}×${c.maxH} px) — выберите другой режим.`;
    v.prepend(d);
  }
  if (wiring.manual) {
    const d = document.createElement("div");
    d.className = "manual";
    d.append("Раскладка изменена вручную. ");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.textContent = "Вернуть автоматическую";
    b.addEventListener("click", () => {
      wiring.key = null;
      refreshAll();
    });
    d.append(b);
    v.append(d);
  } else if (over.length) {
    const d = document.createElement("div");
    d.className = "manual";
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.textContent = "Разложить автоматически";
    b.addEventListener("click", () => {
      wiring.key = null;
      refreshAll();
    });
    d.append(b);
    v.append(d);
  }

  // кисть
  const pal = $("palette");
  pal.innerHTML = "";
  const lab = document.createElement("span");
  lab.textContent = "Кисть:";
  pal.append(lab);
  {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pchip";
    b.setAttribute("aria-pressed", String(wiring.brush === 0));
    b.textContent = "👆 Выбрать карту";
    b.addEventListener("click", () => {
      wiring.brush = 0;
      renderWiring(r);
    });
    pal.append(b);
  }
  const maxPort = ports.reduce((m, p) => Math.max(m, p.port), 0);
  for (let p = 1; p <= maxPort + 1; p++) {
    const P = ports.find((q) => q.port === p);
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pchip" + (P && P.over ? " over" : "");
    b.setAttribute("aria-pressed", String(wiring.brush === p));
    b.innerHTML = `<i style="background:${portColor(p)}"></i>`;
    b.append(p > maxPort ? `Новый порт ${p}` : `Порт ${p}`);
    b.addEventListener("click", () => {
      wiring.brush = p;
      renderWiring(r);
    });
    pal.append(b);
  }
  const hint = document.createElement("span");
  hint.className = "phint";
  hint.textContent =
    wiring.brush === 0
      ? "нажмите на карту — ниже покажу её шлейфы"
      : "проведите мышью по картам, чтобы перевести их на этот порт";
  pal.append(hint);

  // таблица загрузки
  const tb = $("ptBody");
  tb.innerHTML = "";
  for (const p of ports) {
    const tr = document.createElement("tr");
    if (p.over) tr.className = "over";
    else if (p.near) tr.className = "near";
    tr.innerHTML = `<td><i class="sw" style="background:${portColor(p.port)}"></i>${p.port}</td><td>${p.idx.length}</td><td>${fmt(p.bw)}×${fmt(p.bh)}</td><td>${Math.round(p.load * 100)} %<div class="bar"><i style="width:${Math.min(100, p.load * 100).toFixed(1)}%"></i></div></td>`;
    tr.title = `Порт ${p.port}: ${p.idx.length} ${plural(p.idx.length, ["карта", "карты", "карт"])}, прямоугольник ${fmt(p.bw)}×${fmt(p.bh)} = ${fmt(p.area)} px`;
    if (p.port === wiring.brush) tr.classList.add("active-port");
    tr.addEventListener("click", () => {
      wiring.brush = p.port;
      renderWiring(r);
    });
    tr.addEventListener("pointerenter", () => {
      wiring.hoverPort = p.port;
      drawWireMap();
    });
    tr.addEventListener("pointerleave", () => {
      wiring.hoverPort = null;
      drawWireMap();
    });
    tb.append(tr);
  }
  $("ptFoot").textContent =
    `Портов: ${ports.length}. Предел порта — ${fmt(LIMIT)} px по прямоугольнику (${wiring.bits} бит)` +
    (wiring.safe
      ? `, раскладка не выше ${fmt(layoutLimit())} px (запас ${Math.round(RESERVE * 100)} %).`
      : `. Выше ${Math.round((1 - RESERVE) * 100)} % — жёлтым: без запаса.`);
  drawWireMap();
  renderCardView();
}

function renderModes(r, g) {
  const note = $("cardNote"),
    box = $("modesBox");
  const sz = `${fmt(g.colW[0])}×${fmt(g.rowH[0])} px`;
  box.innerHTML = "";
  $("modeWrap").hidden = !!r.cab;
  document
    .querySelectorAll("#modeSeg button")
    .forEach((b) => b.setAttribute("aria-pressed", String(!r.cab && b.dataset.v === wiring.modeUsed)));
  const table = document.createElement("table");
  if (r.cab) {
    const { a, b, fits } = g.blk,
      n = a * b;
    note.className = "cardnote" + (fits.length ? "" : " warn");
    note.textContent = fits.length
      ? `Одна карта на кабинет: ${a}×${b} ${plural(n, ["модуль", "модуля", "модулей"])}, ${sz}. Всего карт: ${fmt(g.cards.length)}. Нужен режим не ниже ${fits[0].name}.`
      : `Одна карта на кабинет, как в VNNOX: всего ${fmt(g.cards.length)}. Но в кабинете ${a}×${b} = ${n} ${plural(n, ["модуль", "модуля", "модулей"])}, а у ${g.model} ${g.per} разъёмов — ни в одном режиме кабинет на одну карту не помещается. Проверьте, что модули в кабинете соединены каскадом, или нужна карта с большим числом разъёмов.`;
    table.innerHTML = `<thead><tr><th>Режим</th><th>Карта берёт, модулей</th><th>Кабинет ${a}×${b}</th></tr></thead><tbody></tbody>`;
    const tb = table.tBodies[0];
    for (const md of CARD_MODES) {
      const tr = document.createElement("tr");
      tr.style.cursor = "default";
      const ok = fits.includes(md);
      tr.innerHTML = `<td>${md.name}</td><td>${md.w} в ширину × до ${maxRowsOf(g.per, md)} в высоту</td><td class="${ok ? "yes" : "no"}">${ok ? "✓ помещается" : "✕ не помещается"}</td>`;
      tb.append(tr);
    }
  } else {
    note.className = "cardnote" + (g.blk.pxOk ? "" : " warn");
    const md = modeOf(wiring.modeUsed);
    note.textContent =
      `Режим ${md.name}: карта ${shapeText(g)} модулей (${sz}), всего ${fmt(g.cards.length)} ${plural(g.cards.length, ["карта", "карты", "карт"])}.` +
      (wiring.mode ? "" : " Режим подобран сам — меньше всего карт; можно выбрать другой.");
    const stats = wiring.stats,
      best = bestModeOf(stats);
    table.innerHTML = `<thead><tr><th>Режим</th><th>Карта, модулей</th><th>Карт</th><th>Портов</th><th>Макс. загрузка порта</th></tr></thead><tbody></tbody>`;
    const tb = table.tBodies[0];
    for (const st of stats) {
      const tr = document.createElement("tr");
      if (st.mode.id === wiring.modeUsed) tr.className = "sel";
      tr.innerHTML = `<td>${st.mode.name}${st.mode.id === best && !st.big ? '<span class="best">оптимально</span>' : ""}${st.big ? '<span class="sub no">больше предела карты</span>' : ""}</td><td>${shapeHtml(st.g)}</td><td>${fmt(st.cards)}</td><td>${fmt(st.ports)}</td><td${st.over ? ' class="no"' : ""}>${Math.round(st.load * 100)} %</td>`;
      tr.title = "Выбрать режим " + st.mode.name;
      tr.addEventListener("click", () => {
        wiring.mode = st.mode.id;
        wiring.key = null;
        refreshAll();
      });
      tb.append(tr);
    }
    const cap = document.createElement("caption");
    const cd = cardOf(g.model);
    cap.textContent = `Высота карты — не больше ${g.per} ÷ ширину модулей и не больше ${cd.maxH} px (${g.model}: до ${cd.maxW}×${cd.maxH} px): ${CARD_MODES.map((m) => Math.max(0, rowsLimitOf(cd, m, r.m))).join(" / ")} модулей. Ряды делятся поровну. Порты — как раскладывает VNNOX.`;
    table.append(cap);
  }
  box.append(table);
}

function drawWireMap() {
  const svgW = $("wiremap"),
    g = wiring.grid,
    ports = wiring.ports;
  if (!g) return;
  const RX = g.colX[g.cols],
    RY = g.rowY[g.rows];
  if (!svgW.parentElement.clientWidth) return; // раздел скрыт — нарисуем, когда появится
  const boxW = svgW.parentElement.clientWidth - 2;
  let scale = boxW / RX;
  if (RY * scale > 560) scale = 560 / RY;
  const pad = 14 / scale;
  svgW.setAttribute("viewBox", `${-pad} ${-pad} ${RX + 2 * pad} ${RY + 2 * pad}`);
  svgW.style.height = Math.round((RY + 2 * pad) * scale) + "px";
  svgW.style.maxWidth = Math.round((RX + 2 * pad) * scale) + "px";
  const NS = 'vector-effect="non-scaling-stroke"';
  const portOf = wiring.assign;
  const over = new Set(ports.filter((p) => p.over).map((p) => p.port));
  const out = [];
  out.push("<defs>");
  for (const p of ports)
    out.push(
      `<marker id="ar${p.port}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="${9 / scale}" markerHeight="${9 / scale}" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0 0L10 5L0 10z" fill="${over.has(p.port) ? "#B42318" : portColor(p.port)}"/></marker>`,
    );
  out.push(
    `<pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45) scale(${1 / scale})"><path d="M0 0V8" stroke="#B42318" stroke-width="2" opacity=".35"/></pattern>`,
  );
  out.push("</defs>");
  // карты и внутренние разъемы HUB75 (J1, J2...)
  const isCab = !!lastResult.cab;
  const modW_px = lastResult.m.res[0],
    modH_px = lastResult.m.res[1];
  const cardModel = wiring.grid.model;
  const modeId = wiring.modeUsed;

  g.cards.forEach((c, i) => {
    const p = portOf[i];
    out.push(
      `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" fill="${portColor(p)}" fill-opacity=".16" stroke="#9AA6B4" stroke-width="1" ${NS}/>`,
    );

    // Подразбиение карты на модули для подписи разъемов J1, J2...
    const mw = Math.round(c.w / modW_px);
    const mh = Math.round(c.h / modH_px);
    if (mw > 0 && mh > 0 && (c.w * scale) / mw >= 24 && (c.h * scale) / mh >= 18) {
      const per = cardModel === "MRV416" ? 16 : 12;
      const wCount = isCab ? lastResult.cab[0] / lastResult.m.size[0] : modeOf(modeId).w;
      const hPerCol = Math.ceil(per / wCount);

      for (let sy = 0; sy < mh; sy++) {
        for (let sx = 0; sx < mw; sx++) {
          const jLab = getExactHubLabel(cardModel, modeId, mw, mh, sx, sy);
          if (jLab) {
            const subX = c.x + sx * modW_px,
              subY = c.y + sy * modH_px;
            out.push(
              `<rect x="${subX + 2}" y="${subY + 2}" width="${modW_px - 4}" height="${modH_px - 4}" fill="rgba(255,255,255,0.25)" rx="2" ${NS}/>`,
            );
            out.push(
              `<text x="${subX + modW_px / 2}" y="${subY + modH_px / 2 + 4}" text-anchor="middle" font-size="${Math.min(11, modW_px * scale * 0.35)}" font-weight="600" fill="${portColor(p)}">${jLab}</text>`,
            );
          }
        }
      }
    }
  });
  // прямоугольники портов
  for (const p of ports) {
    const bad = over.has(p.port);
    if (bad) out.push(`<rect x="${p.x0}" y="${p.y0}" width="${p.bw}" height="${p.bh}" fill="url(#hatch)"/>`);
    out.push(
      `<rect x="${p.x0}" y="${p.y0}" width="${p.bw}" height="${p.bh}" fill="none" stroke="${bad ? "#B42318" : portColor(p.port)}" stroke-width="${bad ? 3 : 2}" ${bad ? "" : 'stroke-dasharray="6 4"'} ${NS}/>`,
    );
  }
  // подписи
  const fs = 12 / scale;
  g.cards.forEach((c, i) => {
    const wpx = c.w * scale,
      hpx = c.h * scale,
      p = portOf[i];
    const P = ports.find((q) => q.port === p);
    const k = P ? P.chain.indexOf(i) + 1 : 0;
    const col = over.has(p) ? "#B42318" : portColor(p);
    const long = `Порт ${p} · карта ${k}`,
      size = `${c.w}×${c.h} px`;
    if (wpx >= long.length * 7.4 + 10 && hpx >= 48) {
      out.push(
        `<text x="${c.x + c.w / 2}" y="${c.y + c.h * 0.27 + fs * 0.35}" text-anchor="middle" font-size="${fs}" font-weight="600" fill="${col}">${long}</text>`,
      );
      if (wpx >= size.length * 6.8 + 10)
        out.push(
          `<text x="${c.x + c.w / 2}" y="${c.y + c.h * 0.76 + fs * 0.35}" text-anchor="middle" font-size="${fs * 0.92}" fill="#5B6776">${size}</text>`,
        );
    } else if (wpx >= 34 && hpx >= 30) {
      out.push(
        `<text x="${c.x + c.w / 2}" y="${c.y + c.h * 0.22 + fs * 0.35}" text-anchor="middle" font-size="${fs * 0.9}" font-weight="600" fill="${col}">${p}·${k}</text>`,
      );
    }
  });
  // цепочки
  for (const p of ports) {
    const col = over.has(p.port) ? "#B42318" : portColor(p.port);
    const pts = p.chain.map((i) => {
      const c = g.cards[i];
      return [c.x + c.w / 2, c.y + c.h / 2];
    });
    const isFlow = p.port === wiring.brush || p.port === wiring.hoverPort;
    for (let s = 0; s + 1 < pts.length; s++) {
      const [x0, y0] = pts[s],
        [x1, y1] = pts[s + 1];
      const len = Math.hypot(x1 - x0, y1 - y0) || 1,
        sh = Math.min(len * 0.3, 18 / scale);
      const dPath = `M${x0 + ((x1 - x0) / len) * sh} ${y0 + ((y1 - y0) / len) * sh}L${x1 - ((x1 - x0) / len) * sh} ${y1 - ((y1 - y0) / len) * sh}`;
      out.push(
        `<path d="${dPath}" stroke="${col}" stroke-width="${isFlow ? 2.6 : 2}" fill="none" marker-end="url(#ar${p.port})" ${NS}/>`,
      );
      if (isFlow)
        out.push(`<path d="${dPath}" stroke="#ffffff" stroke-width="1.6" fill="none" class="cable-flow" ${NS}/>`);
    }
    const r0 = 7 / scale;
    if (pts.length) {
      const [sx, sy] = pts[0];
      out.push(
        `<circle cx="${sx}" cy="${sy}" r="${r0}" fill="#fff" stroke="${col}" stroke-width="2" ${NS}/><text x="${sx}" y="${sy + r0 * 0.45}" text-anchor="middle" font-size="${r0 * 1.25}" font-weight="700" fill="${col}">S</text>`,
      );
    }
    if (pts.length > 1) {
      const [ex, ey] = pts[pts.length - 1];
      out.push(
        `<circle cx="${ex}" cy="${ey}" r="${r0}" fill="${col}" ${NS}/><text x="${ex}" y="${ey + r0 * 0.45}" text-anchor="middle" font-size="${r0 * 1.25}" font-weight="700" fill="#fff">E</text>`,
      );
    }
  }
  const sc = g.cards[wiring.sel];
  if (sc)
    out.push(
      `<rect x="${sc.x}" y="${sc.y}" width="${sc.w}" height="${sc.h}" fill="none" stroke="#16202B" stroke-width="3.5" ${NS}/><rect x="${sc.x}" y="${sc.y}" width="${sc.w}" height="${sc.h}" fill="none" stroke="#fff" stroke-width="1.5" stroke-dasharray="5 4" ${NS}/>`,
    );
  out.push(`<rect x="0" y="0" width="${RX}" height="${RY}" fill="none" stroke="#3A4756" stroke-width="1" ${NS}/>`);
  let html = out.join("");
  if (wiring.mapSide === "back") {
    // вид сзади: всё зеркально по ширине, а надписи читаемые (отражаем их обратно вокруг своей точки)
    html = html.replace(
      /<text x="([-\d.e]+)"/g,
      (m, x) => `<text transform="translate(${2 * Number(x)} 0) scale(-1 1)" x="${x}"`,
    );
    const i = html.indexOf("</defs>") + 7;
    html = html.slice(0, i) + `<g transform="translate(${RX} 0) scale(-1 1)">` + html.slice(i) + "</g>";
  }
  svgW.innerHTML = html;
}

// ручная правка: кисть порта по картам
(function () {
  const svgW = $("wiremap");
  let painting = false;
  function cardAt(e) {
    const g = wiring.grid;
    if (!g) return -1;
    const pt = svgW.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const ctm = svgW.getScreenCTM();
    if (!ctm) return -1;
    const loc = pt.matrixTransform(ctm.inverse());
    if (wiring.mapSide === "back") loc.x = g.colX[g.cols] - loc.x; // схема сзади зеркальна
    if (loc.x < 0 || loc.y < 0 || loc.x >= g.colX[g.cols] || loc.y >= g.rowY[g.rows]) return -1;
    let c = 0;
    while (c + 1 < g.cols && g.colX[c + 1] <= loc.x) c++;
    let r = 0;
    while (r + 1 < g.rows && g.rowY[r + 1] <= loc.y) r++;
    return r * g.cols + c;
  }
  function paint(e) {
    const i = cardAt(e);
    if (wiring.brush === 0) {
      if (i >= 0 && i !== wiring.sel) {
        wiring.sel = i;
        drawWireMap();
        renderCardView();
      }
      return;
    }
    if (i < 0 || wiring.assign[i] === wiring.brush) return;
    wiring.assign[i] = wiring.brush;
    wiring.manual = true;
    if (!lastResult) return;
    const r = lastResult;
    wiring.ports = analyzePorts(wiring.grid, wiring.assign, wiring.snake);
    r.portsNeed = wiring.ports.length;
    r.portsOver = wiring.ports.filter((p) => p.over);
    r.portsAuto = analyzePorts(wiring.grid, autoLayout(wiring.grid, wiring.snake), wiring.snake).length;
    r.portsForCtrl = r.portsOver.length ? Math.max(r.portsNeed, r.portsAuto) : r.portsNeed;
    $("sPorts").textContent =
      fmt(r.portsNeed) +
      (r.portsNeed > r.ports ? ` (по пикселям ${fmt(r.ports)})` : "") +
      (r.portsOver.length ? " — перегруз!" : "");
    renderControllers($("listAsync"), ASYNC_CONTROLLERS, r);
    renderControllers($("listSync"), SYNC_CONTROLLERS, r);
    renderWiring(r);
    if (v3.view !== "plan") draw3D(r);
    renderSummary(r);
  }
  svgW.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    painting = true;
    paint(e);
  });
  svgW.addEventListener("pointermove", (e) => {
    if (painting && e.pointerType === "mouse") paint(e);
  });
  window.addEventListener("pointerup", () => {
    painting = false;
  });
})();
