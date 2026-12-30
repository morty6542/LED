// Расчёт экрана: размеры, кратность, разрешение, ввод
// Часть калькулятора LED-экранов. Файлы подключаются по порядку номеров и работают в общей области видимости.

// =====================================================================
//  Логика
// =====================================================================
const $ = (id) => document.getElementById(id);
const fmt = (n) => n.toLocaleString("ru-RU");
const fmtDec = (n, digits = 2) => n.toLocaleString("ru-RU", { maximumFractionDigits: digits });
const fmtMillions = (n) => fmtDec(n / 1e6) + "\u00A0млн";

function plural(n, [one, few, many]) {
  const m10 = n % 10,
    m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}
// Кратность с учётом дробных размеров (337,5 мм, 168,75 мм)
const isMultiple = (v, step) => Math.abs(v / step - Math.round(v / step)) < 1e-9;

const COMMON_RATIOS = [
  [16, 9],
  [21, 9],
  [32, 9],
  [9, 16],
];
function aspectRatio(w, h) {
  w = Math.round(w * 100);
  h = Math.round(h * 100);
  const g = gcd(w, h),
    a = w / g,
    b = h / g;
  if (a <= 32 && b <= 32) return `${a}:${b}`;
  const r = w / h;
  for (const [x, y] of COMMON_RATIOS) {
    if (Math.abs(r / (x / y) - 1) < 0.015) return `≈\u00A0${x}:${y}`;
  }
  return r >= 1 ? `${fmtDec(r)}:1` : `1:${fmtDec(1 / r)}`;
}

function signalText(pixels) {
  if (pixels <= FULLHD) return "1 × FullHD";
  if (pixels <= UHD_4K) return `1 × 4K или ${Math.ceil(pixels / FULLHD)} × FullHD`;
  return `${Math.ceil(pixels / UHD_4K)} × 4K`;
}

const moduleSel = $("module");
const cabinetSel = $("cabinet");
const statusEl = $("status");
const stage = $("stage");
const svg = $("screen");

const GROUPS = {
  mm: { el: $("groupMm"), inputs: [$("mmW"), $("mmH")] },
  mod: { el: $("groupMod"), inputs: [$("modX"), $("modY")] },
  px: { el: $("groupPx"), inputs: [$("pxW"), $("pxH")] },
};

const TEXT = {
  mm: {
    ask: ["ширину экрана в мм", "высоту экрана в мм"],
    label: ["Ширина", "Высота"],
    must: "должна быть кратна",
    unit: "\u00A0мм",
  },
  mod: {
    ask: ["количество модулей по ширине", "количество модулей по высоте"],
    label: ["Число модулей по ширине", "Число модулей по высоте"],
    must: "должно быть кратно",
    unit: "",
  },
  px: {
    ask: ["ширину в пикселях", "высоту в пикселях"],
    label: ["Ширина в пикселях", "Высота в пикселях"],
    must: "должна быть кратна",
    unit: "\u00A0px",
  },
};

const HINT =
  "Заполните одну пару полей: размер, количество модулей или разрешение. Остальное рассчитается автоматически.";

let source = null; // группа полей, которую пользователь ввёл сам
let notice = ""; // разовое сообщение (например, о сбросе кабинета)
let lastResult = null;
let timer = null;
let modRotated = false; // поворот модуля на 90°

function getMod(name = moduleSel.value, rot = modRotated) {
  const base = MODULES[name];
  if (!base) return null;
  if (!rot || base.size[0] === base.size[1]) return base;
  return Object.assign({}, base, {
    res: [base.res[1], base.res[0]],
    size: [base.size[1], base.size[0]],
    rotated: true,
  });
}

function syncOrientUI() {
  const base = MODULES[moduleSel.value];
  const isSquare = base && base.size[0] === base.size[1];
  const isSoft = typeof bstate !== "undefined" && bstate.kind === "soft";
  const box = $("orientBox");
  if (!box) return;
  box.hidden = Boolean(isSquare || isSoft);
  if ((isSquare || isSoft) && modRotated) modRotated = false;
  document
    .querySelectorAll("#orientSeg button")
    .forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.v === "1") === modRotated)));
  if (typeof fillModules === "function" && typeof bstate !== "undefined") {
    const cur = moduleSel.value;
    fillModules(bstate.kind);
    moduleSel.value = cur;
  } else {
    for (const opt of moduleSel.options) {
      const bm = MODULES[opt.value];
      if (!bm) continue;
      const rx = modRotated && bm.size[0] !== bm.size[1] ? bm.res[1] : bm.res[0];
      const ry = modRotated && bm.size[0] !== bm.size[1] ? bm.res[0] : bm.res[1];
      opt.textContent = `${opt.value}, ${rx}×${ry} px`;
    }
  }
}

// ---------- Заполнение списков ----------
for (const [name, m] of Object.entries(MODULES)) {
  moduleSel.add(new Option(`${name}, ${m.res[0]}×${m.res[1]} px`, name));
}
moduleSel.value = DEFAULT_MODULE;

function fillCabinets() {
  const m = getMod();
  const prev = cabinetSel.value;
  cabinetSel.innerHTML = "";
  cabinetSel.add(new Option("Без кабинетов", ""));
  let kept = false;
  for (const [name, [w, h]] of Object.entries(CABINETS)) {
    const fits = isMultiple(w, m.size[0]) && isMultiple(h, m.size[1]);
    const opt = new Option(fits ? name : `${name} (не подходит к модулю)`, name);
    opt.disabled = !fits;
    cabinetSel.add(opt);
    if (fits && name === prev) kept = true;
  }
  cabinetSel.value = kept ? prev : "";
  return prev && !kept ? prev : null;
}
fillCabinets();

$("note").textContent =
  `Число портов RJ45 берётся из раскладки карт: порт держит до ${fmt(PIXELS_PER_PORT)} px (8 бит) по правилу прямоугольника. Ёмкость контроллера не больше, чем «портов × предел порта».`;

// ---------- События ----------
function setSource(key) {
  source = key;
  for (const [k, g] of Object.entries(GROUPS)) g.el.classList.toggle("is-source", k === key);
}

for (const [key, g] of Object.entries(GROUPS)) {
  for (const input of g.inputs) {
    input.addEventListener("input", () => {
      setSource(key);
      notice = "";
      clearTimeout(timer);
      timer = setTimeout(calculate, 350);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") calculate();
    });
  }
}

moduleSel.addEventListener("change", () => {
  wiring.mode = null;
  syncOrientUI();
  const reset = fillCabinets();
  notice = reset ? `Кабинет ${reset} не подходит к модулю ${moduleSel.value}, выбор сброшен.` : "";
  calculate();
});

document.querySelectorAll("#orientSeg button").forEach((b) =>
  b.addEventListener("click", () => {
    const rot = b.dataset.v === "1";
    if (modRotated === rot) return;
    modRotated = rot;
    wiring.mode = null;
    wiring.key = null;
    syncOrientUI();
    const reset = fillCabinets();
    notice = reset
      ? `При вертикальном положении модуля кабинет ${reset} не подходит, выбор сброшен.`
      : "";
    calculate();
  }),
);

cabinetSel.addEventListener("change", () => {
  notice = "";
  calculate();
});

$("clear").addEventListener("click", () => {
  for (const g of Object.values(GROUPS)) g.inputs.forEach((i) => (i.value = ""));
  setSource(null);
  notice = "";
  calculate();
});

new ResizeObserver(() => {
  if (lastResult) {
    if (v3.view === "plan") drawScreen(lastResult);
    else draw3D(lastResult);
  }
}).observe(stage);

// ---------- Расчёт ----------
function readValue(input, allowDecimal = false) {
  const raw = input.value.replace(/[\s\u00A0]/g, "").replace(",", ".");
  if (raw === "") return { empty: true };
  if (!(allowDecimal ? /^\d+(\.\d{1,3})?$/ : /^\d+$/).test(raw)) return { invalid: true };
  const v = Number(raw);
  if (v < 1 || v > MAX_VALUE) return { invalid: true };
  return { value: v };
}

function calculate() {
  clearTimeout(timer);
  syncOrientUI();
  const modName = moduleSel.value;
  const m = getMod(modName);
  const cabName = cabinetSel.value;
  const cab = CABINETS[cabName] || null;

  updateSpec(modName, m, cab);
  for (const g of Object.values(GROUPS)) g.inputs.forEach((i) => i.removeAttribute("aria-invalid"));

  if (!source) {
    showStatus(notice || HINT);
    return renderEmpty();
  }

  const group = GROUPS[source];
  const text = TEXT[source];
  const reads = group.inputs.map((input) => readValue(input, source === "mm"));

  const invalid = reads.map((r, i) => (r.invalid ? i : -1)).filter((i) => i >= 0);
  if (invalid.length) {
    invalid.forEach((i) => group.inputs[i].setAttribute("aria-invalid", "true"));
    showStatus(
      source === "mm"
        ? `Нужно число от 1 до ${fmt(MAX_VALUE)}, дробная часть через точку или запятую.`
        : `Нужно целое число от 1 до ${fmt(MAX_VALUE)}.`,
      true,
    );
    return renderEmpty();
  }

  const emptyIndex = reads.findIndex((r) => r.empty);
  if (emptyIndex >= 0) {
    showStatus(`Укажите ${text.ask[emptyIndex]}.`);
    return renderEmpty();
  }

  const values = reads.map((r) => r.value);

  // Проверка кратности: размеру/разрешению модуля, а при выбранном кабинете — кабинету
  const issues = [];
  for (let axis = 0; axis < 2; axis++) {
    const unit = source === "mm" ? m.size[axis] : source === "px" ? m.res[axis] : 1;
    const perCabinet = cab ? cab[axis] / m.size[axis] : 1;
    const step = unit * perCabinet;
    if (!isMultiple(values[axis], step)) issues.push({ axis, step });
  }
  if (issues.length) {
    const reason = cab
      ? `кабинет ${cabName}`
      : source === "mm"
        ? `модуль ${modName}: ${m.size[0]}×${m.size[1]}\u00A0мм`
        : `модуль ${modName}: ${m.res[0]}×${m.res[1]}\u00A0px`;
    showIssues(issues, values, reason);
    return renderEmpty();
  }

  let mx, my;
  if (source === "mm") {
    mx = values[0] / m.size[0];
    my = values[1] / m.size[1];
  } else if (source === "mod") {
    mx = values[0];
    my = values[1];
  } else {
    mx = values[0] / m.res[0];
    my = values[1] / m.res[1];
  }

  const r = {
    modName,
    m,
    rotated: !!m.rotated,
    cabName,
    cab,
    mx,
    my,
    W: mx * m.size[0],
    H: my * m.size[1],
    RX: mx * m.res[0],
    RY: my * m.res[1],
  };
  r.modules = mx * my;
  r.pixels = r.RX * r.RY;
  r.ports = Math.ceil(r.pixels / PIXELS_PER_PORT);
  if (cab) {
    r.cx = r.W / cab[0];
    r.cy = r.H / cab[1];
    r.cabinets = r.cx * r.cy;
  }

  const derived = { mm: [r.W, r.H], mod: [mx, my], px: [r.RX, r.RY] };
  for (const [k, g] of Object.entries(GROUPS)) {
    if (k !== source) g.inputs.forEach((input, axis) => (input.value = derived[k][axis]));
  }

  showStatus(notice);
  renderResult(r);
}

// ---------- Вывод ----------
function updateSpec(modName, m, cab) {
  let s = `Модуль ${modName}${m.rotated ? " (вертикально 90°)" : ""}: ${m.size[0]}×${m.size[1]}\u00A0мм, ${m.res[0]}×${m.res[1]}\u00A0px.`;
  if (cab) {
    const a = cab[0] / m.size[0],
      b = cab[1] / m.size[1],
      n = a * b;
    s += ` В кабинете ${n} ${plural(n, ["модуль", "модуля", "модулей"])} (${a}×${b}).`;
  }
  $("spec").textContent = s;
}

function showStatus(message, isError = false) {
  statusEl.className = "status" + (isError ? " error" : "");
  statusEl.textContent = message || "";
}

function showIssues(issues, values, reason) {
  const group = GROUPS[source];
  const text = TEXT[source];
  statusEl.className = "status error";
  statusEl.innerHTML = "";

  for (const { axis, step } of issues) {
    const input = group.inputs[axis];
    input.setAttribute("aria-invalid", "true");

    const block = document.createElement("div");
    block.className = "issue";
    block.textContent = `${text.label[axis]} ${text.must} ${fmt(step)}${text.unit} (${reason}).`;

    const lower = Math.round(Math.floor(values[axis] / step + 1e-9) * step * 1000) / 1000;
    const options = [lower, lower + step].filter((v) => v > 0 && v <= MAX_VALUE);
    if (options.length) {
      const row = document.createElement("div");
      row.className = "suggest";
      row.append("Подставить:");
      for (const v of options) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "chip";
        chip.textContent = fmt(v) + text.unit;
        chip.addEventListener("click", () => {
          input.value = v;
          calculate();
        });
        row.append(chip);
      }
      block.append(row);
    }
    statusEl.append(block);
  }
}

function renderEmpty() {
  lastResult = null;
  for (const [k, g] of Object.entries(GROUPS)) {
    if (k !== source) g.inputs.forEach((i) => (i.value = ""));
  }
  stage.classList.remove("has-result");
  stage.style.height = "";
  svg.innerHTML = "";
  wiring.grid = null;
  wiring.ports = null;
  renderWiring(null);
  $("legend").textContent = "";
  for (const id of ["sRes", "sPix", "sMod", "sCab", "sArea", "sAspect", "sSignal", "sPorts"]) $(id).textContent = "—";
  renderControllers($("listAsync"), ASYNC_CONTROLLERS, null);
  renderControllers($("listSync"), SYNC_CONTROLLERS, null);
  renderCards(null);
  renderBend(null);
  renderSummary(null);
}

// Подписчики на новый расчёт (например, сцена). Ошибка подписчика не ломает калькулятор.
const resultHooks = [];
function onResult(fn) {
  resultHooks.push(fn);
}
function renderResult(r) {
  try {
    updateFitInfo(r);
  } catch (e) {
    /* медиа ещё не готово при первом расчёте */
  }
  const wasEmpty = !lastResult;
  lastResult = r;
  wiringUpdate(r);
  renderBend(r);
  stage.classList.add("has-result");
  if (wasEmpty) {
    stage.classList.remove("power-on");
    void stage.offsetWidth;
    stage.classList.add("power-on");
  }
  if (v3.view === "plan") drawScreen(r);
  else draw3D(r);

  $("sRes").textContent = `${fmt(r.RX)} × ${fmt(r.RY)} px`;
  $("sPix").textContent = fmt(r.pixels);
  $("sMod").textContent = `${fmt(r.mx)} × ${fmt(r.my)} = ${fmt(r.modules)} шт.`;
  $("sCab").textContent = r.cab ? `${fmt(r.cx)} × ${fmt(r.cy)} = ${fmt(r.cabinets)} шт.` : "Не выбраны";
  $("sArea").textContent = `${fmtDec((r.W * r.H) / 1e6)} м²`;
  $("sAspect").textContent = aspectRatio(r.W, r.H);
  $("sSignal").textContent = signalText(r.pixels);
  $("sPorts").textContent =
    fmt(r.portsNeed) +
    (r.portsNeed > r.ports ? ` (по пикселям ${fmt(r.ports)})` : "") +
    (r.portsOver.length ? " — перегруз!" : "");

  renderControllers($("listAsync"), ASYNC_CONTROLLERS, r);
  renderControllers($("listSync"), SYNC_CONTROLLERS, r);
  renderCards(r);
  renderWiring(r);
  renderSummary(r);
  if (typeof mediaState !== "undefined" && mediaState.mode !== "off" && !mediaState.rafId) {
    tickMedia();
  }
  for (const fn of resultHooks) {
    try {
      fn(r);
    } catch (e) {
      console.error(e);
    }
  }
}

function renderControllers(ul, list, r) {
  ul.innerHTML = "";
  let bestFound = false;
  for (const c of list) {
    const { name, ports, maxW, baseMaxW, maxH, cap: maxPixels, note } = controllerSpec(
      c,
      PIXELS_PER_PORT === PORT_10BIT,
    );
    const li = document.createElement("li");
    const nameEl = document.createElement("span");
    const metaEl = document.createElement("span");
    const stEl = document.createElement("span");
    nameEl.className = "name";
    metaEl.className = "meta";
    stEl.className = "st";
    nameEl.textContent = name;
    metaEl.textContent = `${ports} ${plural(ports, ["порт", "порта", "портов"])} RJ45, до ${fmtMillions(maxPixels)} px, до ${fmt(baseMaxW)}×${fmt(maxH)}`;
    if (maxW > baseMaxW) metaEl.textContent += `; ultra-long до ${fmt(maxW)}×${fmt(maxH)}`;
    if (note) metaEl.textContent += `; ${note}`;

    if (r) {
      const pixelsOk = r.pixels <= maxPixels;
      const need = r.portsForCtrl || r.portsNeed || r.ports;
      const portsOk = ports >= need;
      const sizeOk = r.RX <= maxW && r.RY <= maxH;
      if (pixelsOk && portsOk && sizeOk) {
        li.className = "ok" + (!bestFound ? " best-ctrl" : "");
        if (!bestFound) {
          const b = document.createElement("span");
          b.className = "best-badge";
          b.textContent = "оптимально";
          nameEl.append(b);
          bestFound = true;
        }
        stEl.textContent = "✓ Подходит";
      } else if (!pixelsOk) {
        li.className = "bad";
        stEl.textContent = "✕ Превышен лимит";
        li.title = `Экрану нужно ${fmt(r.pixels)} px, контроллер держит до ${fmt(maxPixels)} px`;
      } else if (!sizeOk) {
        li.className = "bad";
        stEl.textContent = r.RX > maxW ? "✕ Слишком широкий" : "✕ Слишком высокий";
        li.title = `Экран ${fmt(r.RX)}×${fmt(r.RY)} px, контроллер выводит до ${fmt(maxW)}×${fmt(maxH)} px`;
      } else {
        li.className = "bad";
        stEl.textContent = "✕ Мало портов";
        li.title = `Нужно портов RJ45: ${need}, у контроллера: ${ports}`;
      }
    }
    li.append(nameEl, metaEl, stEl);
    ul.append(li);
  }
}

function renderCards(r) {
  const ul = $("listRecv");
  ul.innerHTML = "";
  for (const [name, perCard] of RECEIVING_CARDS) {
    const li = document.createElement("li");
    li.innerHTML = `<span class="name"></span><span class="meta"></span><span class="st"></span>`;
    const chosen = name === cardModelSel.value;
    li.children[0].textContent = name + (chosen ? " — в схеме" : "");
    li.children[1].textContent = `${perCard} разъёмов HUB75`;
    if (r) {
      let g,
        modeId = null;
      if (r.cab) g = chosen && wiring.grid ? wiring.grid : buildCards(r, name, null);
      else if (chosen && wiring.grid) {
        g = wiring.grid;
        modeId = wiring.modeUsed;
      } else {
        const st = modeStats(r, name, wiring.snake);
        modeId = bestModeOf(st);
        g = st.find((x) => x.mode.id === modeId).g;
      }
      li.children[2].textContent = `${fmt(g.cards.length)} шт.`;
      if (modeId) li.children[1].textContent += `, режим ${modeOf(modeId).name}`;
      else if (!g.blk.fits.length) li.children[1].textContent += ", кабинет больше разъёмов";
      if (!g.blk.pxOk) {
        li.className = "bad";
        li.children[1].textContent += `, больше предела ${cardOf(name).maxW}×${cardOf(name).maxH} px`;
      }
    }
    ul.append(li);
  }
}

// ---------- Схема экрана ----------
function drawScreen(r) {
  const pad = { x: 44, top: 6, bottom: 44 };
  // Высота области подстраивается под пропорции экрана, чтобы не было пустого места
  const wanted = ((stage.clientWidth - 2 * pad.x) * r.H) / r.W + pad.top + pad.bottom;
  const height = Math.round(Math.min(Math.max(wanted, 140), 400));
  if (Math.abs(stage.clientHeight - height) > 1) stage.style.height = height + "px";
  const box = stage.getBoundingClientRect();
  const scale = Math.min((box.width - 2 * pad.x) / r.W, (box.height - pad.top - pad.bottom) / r.H);
  if (!(scale > 0)) return;

  const u = (px) => px / scale; // экранные пиксели -> миллиметры схемы
  const vb = [-u(pad.x), -u(pad.top), r.W + u(2 * pad.x), r.H + u(pad.top + pad.bottom)];
  svg.setAttribute("viewBox", vb.join(" "));

  const NS = 'vector-effect="non-scaling-stroke"';
  const out = [];

  out.push(`<defs>
    <radialGradient id="glow" cx="50%" cy="42%" r="75%">
      <stop offset="0" stop-color="#1C2835"/><stop offset="1" stop-color="#0E1419"/>
    </radialGradient>
    <filter id="shadow" filterUnits="userSpaceOnUse" x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}">
      <feDropShadow dx="0" dy="${u(6)}" stdDeviation="${u(9)}" flood-color="#0E1419" flood-opacity="0.28"/>
    </filter>
  </defs>`);
  out.push(`<rect x="0" y="0" width="${r.W}" height="${r.H}" fill="url(#glow)" filter="url(#shadow)"/>`);
  if (typeof mediaState !== "undefined" && mediaState.mode !== "off") {
    updateMediaCanvas(r);
    out.push(
      `<image id="svgMediaImg" x="0" y="0" width="${r.W}" height="${r.H}" preserveAspectRatio="none" href="${mediaState.cv.toDataURL()}"/>`,
    );
  }

  const legend = [];
  const showMap = typeof v3 === "undefined" || v3.showMapping !== false;
  const [mw, mh] = r.m.size;
  if (showMap) {
    if (mw * scale >= 4 && mh * scale >= 4) {
      let d = "";
      for (let i = 1; i < r.mx; i++) d += `M${i * mw} 0V${r.H}`;
      for (let j = 1; j < r.my; j++) d += `M0 ${j * mh}H${r.W}`;
      if (d) out.push(`<path d="${d}" stroke="rgba(150,180,210,0.24)" stroke-width="1" fill="none" ${NS}/>`);
    } else {
      legend.push("Сетка модулей слишком плотная для этого масштаба");
    }

    if (r.cab) {
      const [cw, ch] = r.cab;
      if (cw * scale >= 4 && ch * scale >= 4) {
        let d = "";
        for (let i = 1; i < r.cx; i++) d += `M${i * cw} 0V${r.H}`;
        for (let j = 1; j < r.cy; j++) d += `M0 ${j * ch}H${r.W}`;
        if (d) out.push(`<path d="${d}" stroke="rgba(190,212,235,0.75)" stroke-width="1.5" fill="none" ${NS}/>`);
        legend.push("яркие линии — границы кабинетов");
      }
    }
  }
  out.push(`<rect x="0" y="0" width="${r.W}" height="${r.H}" fill="none" stroke="#3A4756" stroke-width="1" ${NS}/>`);

  // Размерные линии, как на монтажном чертеже
  const tick = u(5),
    gap = u(18),
    fs = u(13);
  const y = r.H + gap;
  const x = r.W + gap;
  out.push(`<g class="dim">
    <path d="M0 ${y}H${r.W}M0 ${y - tick}V${y + tick}M${r.W} ${y - tick}V${y + tick}" ${NS}/>
    <text x="${r.W / 2}" y="${y + u(18)}" text-anchor="middle" font-size="${fs}">${fmt(r.W)}\u00A0мм</text>
    <path d="M${x} 0V${r.H}M${x - tick} 0H${x + tick}M${x - tick} ${r.H}H${x + tick}" ${NS}/>
    <text transform="translate(${x + u(18)} ${r.H / 2}) rotate(-90)" text-anchor="middle" font-size="${fs}">${fmt(r.H)}\u00A0мм</text>
  </g>`);

  svg.innerHTML = out.join("");
  const legendText = legend.join(", ");
  $("legend").textContent = legendText ? legendText[0].toUpperCase() + legendText.slice(1) : "";
  if (BD && !BD.error && !BD.flat)
    $("legend").textContent +=
      (legendText ? ". " : "") +
      (BD.ring ? "Развёртка колонны: ширина — длина по кругу" : "Развёртка дуги: ширина — по дуге");
}
