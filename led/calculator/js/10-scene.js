// Сцена: несколько экранов, холст, порты, контроллеры, 3D сцены
// Часть калькулятора LED-экранов. Файлы подключаются по порядку номеров и работают в общей области видимости.

// =====================================================================
//  СЦЕНА: несколько экранов на одном контроллере (центр, кулисы, колонны).
//  Калькулятор редактирует «активный» экран; сцена хранит параметры каждого
//  экрана (как ссылка на расчёт) и его итоги, место на холсте и в 3D.
// =====================================================================
const SC_COLORS = [
  "#2F6FED",
  "#E8590C",
  "#12B886",
  "#AE3EC9",
  "#F59F00",
  "#E03131",
  "#1098AD",
  "#5C7CFA",
  "#66A80F",
  "#D6336C",
];
const SC_INPUTS = [
  ["auto", "по холсту"],
  ["1920x1080", "1920×1080 (Full HD)"],
  ["1920x1200", "1920×1200"],
  ["2560x1440", "2560×1440"],
  ["3840x2160", "3840×2160 (4K)"],
  ["4096x2160", "4096×2160"],
];
const SC_STORE = "ledCalc.scene.v1";
const SC_HIST = "ledCalc.scene.history"; // прошлые сцены: до 5 штук, новые сверху
function scHistLoad() {
  try {
    const a = JSON.parse(localStorage.getItem(SC_HIST) || "[]");
    return Array.isArray(a) ? a.filter((x) => x && x.d && Array.isArray(x.d.s) && x.d.s.length) : [];
  } catch (_) {
    return [];
  }
}
function scHistPush(d) {
  if (!d || !Array.isArray(d.s) || !d.s.length) return;
  try {
    const js = JSON.stringify(Object.assign({}, d, { on: false }));
    const list = scHistLoad().filter((x) => JSON.stringify(Object.assign({}, x.d, { on: false })) !== js); // без дублей
    list.unshift({ d: JSON.parse(js), at: Date.now() });
    localStorage.setItem(SC_HIST, JSON.stringify(list.slice(0, 5)));
  } catch (_) {}
}
// при открытии страницы начинаем с чистого проекта; прошлую сцену откладываем в историю
(function keepPrevScene() {
  try {
    const t = localStorage.getItem(SC_STORE);
    if (t) {
      scHistPush(JSON.parse(t));
      localStorage.removeItem(SC_STORE);
    }
  } catch (_) {}
})();
function scPrevBtn() {
  const sel = $("scPrev"),
    list = scHistLoad();
  sel.hidden = !list.length;
  sel.innerHTML = "";
  sel.add(new Option(`↶ Прошлые сцены (${list.length})…`, ""));
  list.forEach((x, i) => {
    const d = x.d,
      when = new Date(x.at).toLocaleString("ru-RU", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
    sel.add(
      new Option(
        `${d.t ? d.t + " · " : ""}${d.s
          .map((q) => q.n)
          .slice(0, 3)
          .join(
            ", ",
          )}${d.s.length > 3 ? "…" : ""} · ${d.s.length} ${plural(d.s.length, ["экран", "экрана", "экранов"])} · ${when}`,
        String(i),
      ),
    );
  });
  sel.value = "";
}
const scene = {
  on: false,
  active: 0,
  screens: [],
  input: "auto",
  tab: "canvas",
  batch: false,
  cam: { yaw: -0.35, pitch: 0.18, zoom: 1, panX: 0, panY: 0 },
  map: true,
  joint: true,
  reserve: false,
  sp: null,
  portMap: new Map(),
  clips: [],
  clipSel: null,
  edit: "screens",
  paused: false,
  blocked: false,
  frameNo: 0,
};
let scSeq = 1;

// ---------- снимок активного экрана ----------
function scMetrics(r) {
  const g = wiring.grid,
    ports = wiring.ports || [];
  const kindShape = bstate.kind === "std" ? "flat" : bstate.shape;
  const b = BD && !BD.error ? BD : null;
  return {
    RX: r.RX,
    RY: r.RY,
    W: r.W,
    H: r.H,
    pixels: r.RX * r.RY,
    mx: r.mx,
    my: r.my,
    mod: moduleSel.value,
    rot: !!r.rotated,
    modRes: r.m.res.slice(),
    modMM: r.m.size.slice(),
    model: g ? g.model : cardModelSel.value,
    cards: g ? g.cards.length : 0,
    ports: ports.length,
    maxLoad: ports.reduce((m, p) => Math.max(m, p.load), 0),
    near: ports.some((p) => p.near),
    over: ports.some((p) => p.over),
    bits: wiring.bits,
    safe: wiring.safe,
    cardR: g ? g.cards.map((c) => [c.x, c.y, c.w, c.h]) : [],
    chains: ports.map((p) => p.chain.slice()),
    portOver: ports.map((p) => !!p.over),
    cardModel: g ? g.model : "",
    modeUsed: wiring.modeUsed || null,
    // шаг размера: кабинет (если выбран) или модуль — в мм и в пикселях
    stepMM: (CABINETS[cabinetSel.value] || r.m.size).slice(),
    stepPx: [0, 1].map((k) => Math.round(((CABINETS[cabinetSel.value] || r.m.size)[k] / r.m.size[k]) * r.m.res[k])),
    kindName: KIND_NAME[bstate.kind] || "",
    shape: kindShape,
    ring: !!(b && b.ring),
    theta: b && Number.isFinite(b.theta) ? b.theta : 0,
    R: b && Number.isFinite(b.R) ? b.R : 0,
    dir: b ? b.dir : "concave",
  };
}
function sceneCapture(r) {
  if (!scene.on || !r || scene.clearing) return;
  if (!scene.screens.length) {
    scene.screens.push(scNewScreen("", null, "Центр"));
    scene.active = 0;
  }
  const sc = scene.screens[scene.active];
  if (!sc) return;
  sc.params = buildParams(false).toString();
  sc.m = scMetrics(r);
  // экран стал больше — проверим, не налез ли на соседей на холсте (позицию не двигаем молча)
  if (!scene.batch) {
    renderScene();
    sceneSave();
  }
}

// ---------- переключение экранов ----------
function sceneLoadScreen(i) {
  const sc = scene.screens[i];
  if (!sc) return;
  scene.active = i;
  applyParams(new URLSearchParams(sc.params), { reset: true, noView: true });
}
function sceneRecomputeAll(activeIdx) {
  scene.batch = true;
  try {
    for (let i = 0; i < scene.screens.length; i++) sceneLoadScreen(i);
  } finally {
    scene.batch = false;
  }
  sceneLoadScreen(Math.min(activeIdx, scene.screens.length - 1));
}
function scNewScreen(params, m, name) {
  const used = new Set(scene.screens.map((s) => s.color));
  const color = SC_COLORS.find((c) => !used.has(c)) || SC_COLORS[scene.screens.length % SC_COLORS.length];
  return {
    id: scSeq++,
    name: name || `Экран ${scene.screens.length + 1}`,
    color,
    params,
    m,
    pos: { x: 0, y: 0, z: 0, yaw: 0 },
    cv: { x: 0, y: 0 },
    lock: false,
    ctl: 0,
    lay: null,
  };
}

// ---------- включение / выключение ----------
function sceneEnable(on) {
  scene.on = !!on;
  $("sceneSec").hidden = !scene.on;
  $("sceneToggle").setAttribute("aria-pressed", String(scene.on));
  $("modeSingle").setAttribute("aria-pressed", String(!scene.on));
  if (typeof allVideos === "function")
    allVideos().forEach((v) => {
      if (!scene.on) v.pause();
      else if (!scene.paused) v.play().catch(() => {});
    });
  if (!scene.on) $("scEdit").hidden = true;
  if (scene.on && !scene.screens.length && lastResult) {
    const sc = scNewScreen(buildParams(false).toString(), scMetrics(lastResult), "Центр");
    scene.screens.push(sc);
    scene.active = 0;
  }
  if (scene.on && lastResult) sceneCapture(lastResult);
  renderScene();
  sceneSave();
  scPrevBtn();
}
function sceneSuspend() {
  scene.on = false;
} // открыли обычную ссылку на один экран — сцена ждёт

// ---------- добавление, копии, удаление ----------
function sceneAdd(kind) {
  if (!lastResult) {
    toast("Сначала посчитайте экран");
    return;
  }
  sceneCapture(lastResult);
  const src = scene.screens[scene.active];
  const sc = scNewScreen(
    src.params,
    Object.assign({}, src.m),
    kind === "mirror" ? scMirrorName(src.name) : src.name + " (копия)",
  );
  if (kind === "new") sc.name = `Экран ${scene.screens.length + 1}`;
  // место в 3D
  if (kind === "mirror") {
    sc.pos = { x: -src.pos.x || -(src.m.W / 2 + 600 + sc.m.W / 2), y: src.pos.y, z: src.pos.z, yaw: -src.pos.yaw };
  } else {
    const right = Math.max(...scene.screens.map((s) => s.pos.x + scFootprint(s) / 2));
    sc.pos = { x: right + 600 + scFootprint(sc) / 2, y: 0, z: 0, yaw: 0 };
  }
  scene.screens.push(sc);
  scPlaceOnCanvas(sc);
  scene.active = scene.screens.length - 1;
  renderScene();
  sceneSave();
  toast(
    kind === "mirror"
      ? "Добавлена зеркальная копия — измените её в калькуляторе"
      : "Экран добавлен — настройте его в калькуляторе ниже",
  );
}
function scMirrorName(n) {
  if (/лев/i.test(n)) return n.replace(/лев(ая|ый|ое)?/i, (m) => m.replace(/лев/i, "прав"));
  if (/прав/i.test(n)) return n.replace(/прав(ая|ый|ое)?/i, (m) => m.replace(/прав/i, "лев"));
  return n + " (зеркально)";
}
function sceneRemove(i) {
  if (scene.screens.length <= 1) {
    toast("В сцене должен остаться хотя бы один экран");
    return;
  }
  scene.screens.splice(i, 1);
  const next = scene.active > i ? scene.active - 1 : scene.active === i ? Math.max(0, i - 1) : scene.active;
  sceneLoadScreen(Math.min(next, scene.screens.length - 1));
  renderScene();
  sceneSave();
}
function scFootprint(s) {
  const m = s.m;
  if (!m) return 1000;
  if (m.shape === "ring" && m.R) return 2 * m.R;
  if (m.shape === "arc" && m.R && m.theta) return 2 * m.R * Math.sin(Math.min(m.theta, Math.PI) / 2) || m.W;
  return m.W;
}
// расставить: первый экран — в центре, «левые» по названию — слева, «правые» — справа,
// остальные по очереди справа и слева; всё на полу, лицом к зрителю
function sceneLineUp() {
  const gap = 600,
    [c, ...rest] = scene.screens;
  const L = [],
    R = [];
  rest.forEach((s) => {
    if (/лев/i.test(s.name)) L.push(s);
    else if (/прав/i.test(s.name)) R.push(s);
    else (R.length <= L.length ? R : L).push(s);
  });
  c.pos = { x: 0, y: 0, z: 0, yaw: 0 };
  let xr = scFootprint(c) / 2,
    xl = -xr;
  for (const s of R) {
    const f = scFootprint(s);
    s.pos = { x: xr + gap + f / 2, y: 0, z: 0, yaw: 0 };
    xr += gap + f;
  }
  for (const s of L) {
    const f = scFootprint(s);
    s.pos = { x: xl - gap - f / 2, y: 0, z: 0, yaw: 0 };
    xl -= gap + f;
  }
  renderScene();
  sceneSave();
}
// ---------- слой на холсте (как в Resolume): прямоугольник контента, отдельно от экрана ----------
// По умолчанию слой = родное разрешение экрана (1:1). Если растянуть слой, экран берёт этот кусок холста
// и масштабирует под себя; физический размер и разрешение экрана не меняются.
const LW = (sc) => (sc.lay ? sc.lay.w : sc.m.RX);
const LH = (sc) => (sc.lay ? sc.lay.h : sc.m.RY);
const layScaled = (sc) => !!(sc.lay && sc.m && (sc.lay.w !== sc.m.RX || sc.lay.h !== sc.m.RY));
function scSetLayer(sc, w, h) {
  w = Math.max(8, Math.round(w));
  h = Math.max(8, Math.round(h));
  sc.lay = sc.m && w === sc.m.RX && h === sc.m.RY ? null : { w, h };
  sc._texKey = null;
  renderScene();
  sceneSave();
}
// перевод прямоугольника из пикселей экрана в координаты слоя на холсте
function toLayer(sc, r) {
  const kx = LW(sc) / sc.m.RX,
    ky = LH(sc) / sc.m.RY;
  return {
    x0: sc.cv.x + (r.x0 - sc.cv.x) * kx,
    y0: sc.cv.y + (r.y0 - sc.cv.y) * ky,
    x1: sc.cv.x + (r.x1 - sc.cv.x) * kx,
    y1: sc.cv.y + (r.y1 - sc.cv.y) * ky,
  };
}

// ---------- размеры экранов из сцены (таблица, холст) ----------
const SC_DEFAULT_PARAMS = "kind=std&mod=DM+2.6&cab=500%C3%97500+%D0%BC%D0%BC&w=3000&h=2000&shape=flat&card=MRV416";
const r2 = (v) => Math.round(v * 100) / 100;
// новый размер экрана i в мм: округляем к шагу (кабинет/модуль), пересчитываем экран
function scSetSizeMM(i, wmm, hmm, quiet) {
  const sc = scene.screens[i];
  if (!sc || !sc.m) return;
  const st = sc.m.stepMM;
  const nx = Math.max(1, Math.round(wmm / st[0])),
    ny = Math.max(1, Math.round(hmm / st[1]));
  const W = r2(nx * st[0]),
    H = r2(ny * st[1]);
  if (!quiet && (Math.abs(W - wmm) > 0.01 || Math.abs(H - hmm) > 0.01))
    toast(`Округлено до ${fmt(W)} × ${fmt(H)} мм — шаг ${fmt(st[0])} × ${fmt(st[1])} мм`);
  if (W === sc.m.W && H === sc.m.H) {
    renderScene();
    return;
  }
  const p = new URLSearchParams(sc.params);
  p.set("w", String(W));
  p.set("h", String(H));
  p.delete("man");
  p.delete("hm"); // ручная раскладка под старый размер не годится
  if (lastResult && scene.active !== i) sceneCapture(lastResult);
  sc.params = p.toString();
  sceneLoadScreen(i);
  renderScene();
  sceneSave();
}
function scSetSizePx(i, pw, ph, quiet) {
  const sc = scene.screens[i];
  if (!sc || !sc.m) return;
  const sp = sc.m.stepPx,
    sm = sc.m.stepMM;
  const nx = Math.max(1, Math.round(pw / sp[0])),
    ny = Math.max(1, Math.round(ph / sp[1]));
  if (!quiet && (nx * sp[0] !== pw || ny * sp[1] !== ph))
    toast(`Округлено до ${fmt(nx * sp[0])} × ${fmt(ny * sp[1])} px — шаг ${sp[0]} × ${sp[1]} px`);
  scSetSizeMM(i, nx * sm[0], ny * sm[1], true);
}
// количество экранов: добавляем копии активного (или экран по умолчанию), лишние убираем с конца
function scSetCount(n) {
  n = clamp(Math.round(n) || 1, 1, 20);
  const cur = scene.screens.length;
  if (n === cur) {
    renderScene();
    return;
  }
  if (n < cur) {
    const gone = scene.screens.slice(n).map((x) => x.name);
    if (!confirm(`Убрать ${gone.length === 1 ? "экран" : "экраны"}: ${gone.join(", ")}?`)) {
      renderScene();
      return;
    }
    if (lastResult) sceneCapture(lastResult);
    scene.screens.length = n;
    sceneLoadScreen(Math.min(scene.active, n - 1));
    renderScene();
    sceneSave();
    return;
  }
  if (lastResult && scene.screens.length) sceneCapture(lastResult);
  const src = scene.screens[scene.active],
    base = src && src.params ? src.params : SC_DEFAULT_PARAMS;
  const added = [];
  for (let k = cur; k < n; k++) {
    const sc = scNewScreen(base, null, k === 0 ? "Центр" : `Экран ${k + 1}`);
    scene.screens.push(sc);
    added.push(sc);
  }
  sceneRecomputeAll(cur === 0 ? 0 : scene.active);
  // места: на холсте — свободное место, в зале — правее остальных
  for (const sc of added) {
    if (!sc.m) continue;
    scPlaceOnCanvas(sc);
    const others = scene.screens.filter((x) => x !== sc && x.m && !added.slice(added.indexOf(sc)).includes(x));
    const right = others.length
      ? Math.max(...others.map((x) => x.pos.x + scFootprint(x) / 2))
      : -scFootprint(sc) / 2 - 600;
    sc.pos = { x: right + 600 + scFootprint(sc) / 2, y: 0, z: 0, yaw: 0 };
  }
  renderScene();
  sceneSave();
  toast(`Экранов: ${n}. Задайте размер каждого в таблице или настройте полностью кнопкой ⚙`);
}
// пара полей «ширина × высота»: применяем, когда фокус ушёл из пары или нажат Enter —
// иначе таблица перерисуется посреди ввода второго числа
function pairApply(els, fn) {
  let t = null;
  const go = () => {
    clearTimeout(t);
    t = setTimeout(() => {
      if (els.includes(document.activeElement)) return;
      if (els.some((x) => x.dataset.dirty)) {
        els.forEach((x) => delete x.dataset.dirty);
        fn();
      }
    }, 0);
  };
  els.forEach((x) => {
    x.addEventListener("input", () => {
      x.dataset.dirty = "1";
    });
    x.addEventListener("blur", go);
    x.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        els.forEach((y) => delete y.dataset.dirty);
        fn();
      }
    });
  });
}
// модули и кабинеты для типа экрана — как в обычном калькуляторе
function scModList(kind) {
  if (kind === "std") return STD_MODS.slice();
  if (kind === "soft") return BMODS.map(softName);
  return STD_MODS.filter((n) => fits500(MODULES[n]));
}
function scCabList(mod, rot = false) {
  const m = getMod(mod, rot);
  if (!m) return [];
  return Object.entries(CABINETS)
    .filter(([, [w, h]]) => isMultiple(w, m.size[0]) && isMultiple(h, m.size[1]))
    .map(([n]) => n);
}
// смена модуля/кабинета/ориентации экрана из таблицы: размер подгоняем к новому шагу, ручные раскладки сбрасываем
function scSetModule(i, mod, cab, rot) {
  const sc = scene.screens[i];
  if (!sc || !sc.m || !MODULES[mod]) return;
  const p = new URLSearchParams(sc.params),
    kind = p.get("kind") || "std";
  const base = MODULES[mod];
  const isRot = rot !== undefined ? !!rot : p.get("rot") === "1";
  const canRot = kind !== "soft" && base && base.size[0] !== base.size[1];
  const finalRot = canRot && isRot;
  if (kind === "std") {
    if (!cab || !scCabList(mod, finalRot).includes(cab)) cab = "";
  } else cab = p.get("cab") || "";
  const m = getMod(mod, finalRot);
  const st = cab && CABINETS[cab] ? CABINETS[cab] : m.size;
  const W0 = sc.m.W,
    H0 = sc.m.H;
  const W = r2(Math.max(1, Math.round(W0 / st[0])) * st[0]),
    H = r2(Math.max(1, Math.round(H0 / st[1])) * st[1]);
  p.set("mod", mod);
  if (finalRot) p.set("rot", "1");
  else p.delete("rot");
  if (cab) p.set("cab", cab);
  else p.delete("cab");
  p.set("w", String(W));
  p.set("h", String(H));
  for (const k of ["man", "hm", "cm"]) p.delete(k);
  if (lastResult && scene.active !== i) sceneCapture(lastResult);
  sc.params = p.toString();
  sceneLoadScreen(i);
  if (Math.abs(W - W0) > 0.01 || Math.abs(H - H0) > 0.01)
    toast(`Размер подогнан под новый шаг: ${fmt(W)} × ${fmt(H)} мм`);
  renderScene();
  sceneSave();
}
function renderScRows() {
  const tb = $("scRows");
  if (!tb) return;
  const focus =
    document.activeElement && tb.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  tb.innerHTML = "";
  scene.screens.forEach((sc, i) => {
    const m = sc.m,
      tr = document.createElement("tr");
    if (i === scene.active) tr.className = "act";
    const shape = m ? (m.shape === "arc" ? "дуга" : m.shape === "ring" ? "колонна" : "плоский") : "";
    tr.innerHTML = `<td><i class="sw" style="background:${sc.color}"></i></td>
      <td><input class="n" data-key="n${i}" maxlength="60" aria-label="Название"></td>
      <td class="t"><div class="mm"><select class="mini" data-key="mod${i}" aria-label="Модуль"></select><button type="button" class="btn rot" data-key="rot${i}" title="Положение модуля: горизонтально / вертикально (90°)"></button><select class="mini" data-key="cab${i}" aria-label="Кабинет"></select><span class="kind"></span></div></td>
      <td><input class="d" data-key="w${i}" inputmode="decimal" aria-label="Ширина, мм"></td>
      <td><input class="d" data-key="h${i}" inputmode="decimal" aria-label="Высота, мм"></td>
      <td><input class="d" data-key="pw${i}" inputmode="numeric" aria-label="Ширина, px"><span class="x">×</span><input class="d" data-key="ph${i}" inputmode="numeric" aria-label="Высота, px"></td>
      <td class="p"></td>
      <td><div class="cm"><label class="btn scfile" title="Свой контент экрана (вместо куска холста)">📁<input type="file" accept="image/*,video/*"></label><span class="cmn"></span><select class="mini fit" aria-label="Как вписать"><option value="contain">вписать</option><option value="cover">заполнить</option><option value="stretch">растянуть</option><option value="pixel">1:1</option></select><button type="button" class="btn rm" title="Убрать свой контент">✕</button></div></td>
      <td><button type="button" class="btn cfg" title="Все параметры экрана — в калькуляторе ниже">⚙ Настроить</button></td>`;
    const [nI, wI, hI, pwI, phI] = tr.querySelectorAll("input");
    nI.value = sc.name;
    // модуль и кабинет: выбор как в калькуляторе, компактно
    const p0 = new URLSearchParams(sc.params || ""),
      kind = p0.get("kind") || "std";
    const mSel = tr.querySelector('select[data-key^="mod"]'),
      rBtn = tr.querySelector('button[data-key^="rot"]'),
      cSel = tr.querySelector('select[data-key^="cab"]');
    if (m) {
      for (const n of scModList(kind)) mSel.add(new Option(n, n));
      if (![...mSel.options].some((o) => o.value === m.mod)) mSel.add(new Option(m.mod, m.mod));
      mSel.value = m.mod;
      const baseM = MODULES[m.mod];
      const canRot = kind !== "soft" && baseM && baseM.size[0] !== baseM.size[1];
      rBtn.hidden = !canRot;
      rBtn.setAttribute("aria-pressed", String(!!m.rot));
      rBtn.textContent = m.rot ? "▯ 90°" : "▭";
      rBtn.title = m.rot ? "Модуль вертикально (повёрнут на 90°). Нажмите для горизонтального" : "Модуль горизонтально. Нажмите для поворота на 90°";
      if (kind === "std") {
        cSel.add(new Option("без кабинета", ""));
        for (const n of scCabList(m.mod, m.rot)) cSel.add(new Option(n, n));
        cSel.value = p0.get("cab") || "";
      } else cSel.hidden = true;
      tr.querySelector(".kind").textContent =
        kind === "std"
          ? ""
          : kind === "soft"
            ? `гибкий · ${shape}`
            : `${kind === "lock" ? "замки" : "гибкий кабинет"} · ${shape}`;
      mSel.title = `Шаг пикселя и разрешение модуля ${m.modRes[0]}×${m.modRes[1]} px`;
      mSel.addEventListener("change", () => scSetModule(i, mSel.value, cSel.value, m.rot));
      rBtn.addEventListener("click", () => scSetModule(i, mSel.value, cSel.value, !m.rot));
      cSel.addEventListener("change", () => scSetModule(i, mSel.value, cSel.value, m.rot));
    } else {
      mSel.hidden = rBtn.hidden = cSel.hidden = true;
      tr.querySelector(".kind").textContent = "нет расчёта";
    }
    tr.querySelector(".p").textContent = m ? String(m.ports) : "—";
    if (m) {
      wI.value = String(m.W);
      hI.value = String(m.H);
      pwI.value = String(m.RX);
      phI.value = String(m.RY);
      wI.title = hI.title = `шаг ${fmt(m.stepMM[0])} × ${fmt(m.stepMM[1])} мм`;
      pwI.title = phI.title = `шаг ${m.stepPx[0]} × ${m.stepPx[1]} px`;
    } else [wI, hI, pwI, phI].forEach((x) => (x.disabled = true));
    nI.addEventListener("change", () => {
      sc.name = nI.value.slice(0, 60) || "Экран";
      sc._texKey = null;
      renderScene();
      sceneSave();
    });
    const mm = () => {
      const w = parseNum(wI.value),
        h = parseNum(hI.value);
      if (w > 0 && h > 0) scSetSizeMM(i, w, h);
      else renderScene();
    };
    const px = () => {
      const w = parseNum(pwI.value),
        h = parseNum(phI.value);
      if (w > 0 && h > 0) scSetSizePx(i, w, h);
      else renderScene();
    };
    pairApply([wI, hI], mm);
    pairApply([pwI, phI], px);
    // свой контент экрана
    const cmF = tr.querySelector('.cm input[type="file"]'),
      cmN = tr.querySelector(".cmn"),
      cmFit = tr.querySelector(".fit"),
      cmRm = tr.querySelector(".rm");
    if (sc.media) {
      cmN.textContent = sc.media.name;
      cmN.title = sc.media.name;
      cmN.classList.toggle("miss", !sc.media.el);
      if (!sc.media.el) cmN.textContent = "⚠ " + sc.media.name;
      cmFit.value = sc.media.fit || "contain";
    } else {
      cmN.textContent = "— кусок холста";
      cmFit.hidden = true;
      cmRm.hidden = true;
    }
    cmF.addEventListener("change", () => {
      const f = cmF.files && cmF.files[0];
      cmF.value = "";
      if (f) scSetScreenMedia(sc, f);
    });
    cmFit.addEventListener("change", () => {
      if (sc.media) {
        sc.media.fit = cmFit.value;
        renderScene();
        sceneSave();
      }
    });
    cmRm.addEventListener("click", () => scClearScreenMedia(sc));
    tr.querySelector(".cfg").addEventListener("click", () => {
      if (i !== scene.active) {
        if (lastResult) sceneCapture(lastResult);
        sceneLoadScreen(i);
        renderScene();
      }
      const lay = document.querySelector(".layout");
      if (lay) lay.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    tb.append(tr);
  });
  if (focus) {
    const el = tb.querySelector(`[data-key="${focus}"]`);
    if (el) el.focus();
  }
  const cnt = $("scCount");
  if (document.activeElement !== cnt) cnt.value = String(scene.screens.length || 0);
  $("scCntMinus").disabled = scene.screens.length <= 1;
  // поля активного экрана на холсте
  const a = scene.screens[scene.active],
    am = a && a.m;
  $("scSizeBar").hidden = !am;
  if (am) {
    $("scSizeName").textContent = `«${a.name}» на холсте:`;
    for (const [id, v] of [
      ["scCvX", a.cv.x],
      ["scCvY", a.cv.y],
      ["scPxW", LW(a)],
      ["scPxH", LH(a)],
    ])
      if (document.activeElement !== $(id)) $(id).value = String(v);
    $("scLay11").disabled = !layScaled(a);
    $("scStepHint").textContent = layScaled(a)
      ? `экран ${am.RX}×${am.RY} px · масштаб ${Math.round((LW(a) / am.RX) * 100)}×${Math.round((LH(a) / am.RY) * 100)} %`
      : `экран ${am.RX}×${am.RY} px · 1:1`;
  }
}

// ---------- холст (раскладка в пикселях) ----------
function scBounds() {
  let w = 0,
    h = 0;
  for (const s of scene.screens)
    if (s.m) {
      w = Math.max(w, s.cv.x + LW(s));
      h = Math.max(h, s.cv.y + LH(s));
    }
  return { w, h };
}
function scFrame() {
  if (scene.input === "auto") {
    const b = scBounds();
    return { w: b.w, h: b.h, auto: true };
  }
  const [w, h] = scene.input.split("x").map(Number);
  return { w, h, auto: false };
}
const scOverlap = (a, b) =>
  a.m &&
  b.m &&
  a.cv.x < b.cv.x + LW(b) &&
  b.cv.x < a.cv.x + LW(a) &&
  a.cv.y < b.cv.y + LH(b) &&
  b.cv.y < a.cv.y + LH(a);
function scOverlaps() {
  const out = [];
  for (let i = 0; i < scene.screens.length; i++)
    for (let j = i + 1; j < scene.screens.length; j++)
      if (scOverlap(scene.screens[i], scene.screens[j])) out.push([i, j]);
  return out;
}
function scPlaceOnCanvas(sc) {
  // справа от занятого, если влезает во вход; иначе — новой строкой снизу
  const others = scene.screens.filter((s) => s !== sc && s.m);
  const fr = scFrame(),
    limW = fr.auto ? Infinity : fr.w;
  let best = null;
  for (const o of others.concat([null])) {
    const x = o ? o.cv.x + LW(o) : 0,
      y = o ? o.cv.y : 0;
    const cand = { cv: { x, y }, m: sc.m };
    if (x + LW(sc) > limW) continue;
    if (others.some((s) => scOverlap(cand, s))) continue;
    if (!best || y < best.y || (y === best.y && x < best.x)) best = { x, y };
  }
  if (!best) best = { x: 0, y: scBounds().h };
  sc.cv = best;
}
// Оптимизатор холста — по алгоритму LED Canvas Optimizer: укладка «по горизонту» при заданной ширине,
// перебор ширин и выбор лучшей по критерию. Закреплённые экраны остаются на месте.
function scPackWithWidth(width, movable) {
  const arr = movable.map((s) => ({ s, w: LW(s), h: LH(s) })).sort((a, b) => b.h - a.h || b.w - a.w);
  const placed = scene.screens.filter((s) => s.m && s.lock).map((s) => ({ x: s.cv.x, y: s.cv.y, w: LW(s), h: LH(s) }));
  for (const a of arr) {
    let best = null;
    const xs = new Set([0]);
    placed.forEach((p) => {
      xs.add(p.x);
      xs.add(p.x + p.w);
      xs.add(Math.max(0, p.x + p.w - a.w));
    });
    for (const x of xs) {
      if (x < 0 || x + a.w > width) continue;
      let y = 0;
      for (const p of placed) if (x < p.x + p.w && x + a.w > p.x) y = Math.max(y, p.y + p.h);
      const score = y * width + (x + a.w);
      if (!best || score < best.score) best = { x, y, score };
    }
    if (!best) best = { x: 0, y: placed.length ? Math.max(...placed.map((p) => p.y + p.h)) : 0 };
    a.s.cv = { x: best.x, y: best.y };
    placed.push({ x: best.x, y: best.y, w: a.w, h: a.h });
  }
  return scBounds();
}
let scUndoCv = null;
function scOptimize(mode) {
  const S = scene.screens.filter((s) => s.m),
    movable = S.filter((s) => !s.lock);
  if (!movable.length) {
    toast("Все экраны закреплены — нечего раскладывать");
    return;
  }
  const fr = scFrame();
  const uw = parseNum($("scOptW").value),
    uh = parseNum($("scOptH").value);
  const maxW = Math.min(fr.auto ? Infinity : fr.w, uw > 0 ? uw : Infinity),
    maxH = Math.min(fr.auto ? Infinity : fr.h, uh > 0 ? uh : Infinity);
  const snap = () => S.map((s) => ({ x: s.cv.x, y: s.cv.y }));
  const restore = (st) =>
    S.forEach((s, i) => {
      s.cv = { x: st[i].x, y: st[i].y };
    });
  const start = snap();
  const maxScreenW = Math.max(...movable.map((s) => LW(s))),
    sumW = movable.reduce((a, s) => a + LW(s), 0);
  const lockedRight = Math.max(0, ...S.filter((s) => s.lock).map((s) => s.cv.x + LW(s)));
  const total = movable.reduce((a, s) => a + s.m.pixels, 0),
    base = Math.max(maxScreenW, Math.ceil(Math.sqrt(total)));
  const cands = new Set([sumW, maxScreenW, lockedRight, sumW + lockedRight]);
  for (let f = 0.5; f <= 1.6001; f += 0.05) cands.add(Math.max(maxScreenW, Math.round((base * f) / 10) * 10));
  if (Number.isFinite(maxW)) cands.add(maxW);
  let best = null;
  for (const w of cands) {
    if (w < maxScreenW || w > maxW) continue;
    restore(start);
    const q = scPackWithWidth(w, movable);
    if (q.w > maxW || q.h > maxH) continue;
    let score;
    if (mode === "width") score = q.w * 1e6 + q.h;
    else if (mode === "height") score = q.h * 1e6 + q.w;
    else if (mode === "balanced") score = Math.abs(q.w / q.h - 16 / 9) * q.w * q.h + q.w * q.h * 1e-6;
    else score = q.w * q.h;
    if (!best || score < best.score) best = { score, st: snap() };
  }
  if (!best) {
    restore(start);
    toast("Не удалось уложиться в заданные пределы — увеличьте вход или уберите ограничение");
    return;
  }
  scUndoCv = start;
  $("scUndo").hidden = false;
  restore(best.st);
  if (!S.some((s) => s.lock)) {
    // без закреплённых — прижимаем к началу координат
    const mx = Math.min(...S.map((s) => s.cv.x)),
      my = Math.min(...S.map((s) => s.cv.y));
    S.forEach((s) => {
      s.cv = { x: s.cv.x - mx, y: s.cv.y - my };
    });
  }
  renderScene();
  sceneSave();
  const q = scBounds();
  toast(`Холст ${fmt(q.w)}×${fmt(q.h)} px`);
}

// ---------- несколько контроллеров: экраны делятся между контроллерами целиком ----------
const SC_ALL_CTRL = () =>
  ASYNC_CONTROLLERS.map((c) => ["Асинхронный", ...c]).concat(SYNC_CONTROLLERS.map((c) => ["Синхронный", ...c]));
function scCtrlSpec(name, bits10) {
  const c = SC_ALL_CTRL().find((x) => x[1] === name);
  if (!c) return null;
  const [grp, nm, maxPx0, ports, maxW, maxH] = c;
  return { grp, name: nm, ports, maxW, maxH, cap: Math.min(maxPx0, ports * (bits10 ? PORT_10BIT : PORT_8BIT)) };
}
// ---------- общая змейка: порты сцены считаются по холсту ----------
// Контроллер грузит порт прямоугольником на своём холсте. Значит, хвосты портов соседних на холсте
// экранов можно объединить в один порт (перемычка с экрана на экран), если общий прямоугольник ≤ предела.
const SC_MAX_JUMP = 15; // м: длиннее перемычку между экранами не предлагаем — проще отдельный порт
const rUnion = (a, b) => ({
  x0: Math.min(a.x0, b.x0),
  y0: Math.min(a.y0, b.y0),
  x1: Math.max(a.x1, b.x1),
  y1: Math.max(a.y1, b.y1),
});
const rArea = (b) => (b.x1 - b.x0) * (b.y1 - b.y0);
function scLimit() {
  const b10 = scene.screens.some((x) => x.m && x.m.bits === 10),
    port = b10 ? PORT_10BIT : PORT_8BIT;
  return { port, lim: Math.floor(port * (scene.reserve ? 1 - RESERVE : 1)), b10 };
}
function scCardRect(sc, ci) {
  const [x, y, w, h] = sc.m.cardR[ci];
  return { x0: sc.cv.x + x, y0: sc.cv.y + y, x1: sc.cv.x + x + w, y1: sc.cv.y + y + h };
}
const rCenter = (r) => [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
function scBuildPorts() {
  const { port, lim } = scLimit(),
    P = [];
  const S = scene.screens.filter((x) => x.m && x.m.cardR && x.m.chains);
  // кластеры экранов, связанных общими портами (они обязаны быть на одном контроллере)
  const root = new Map(S.map((x) => [x, x])),
    find = (x) => {
      while (root.get(x) !== x) x = root.get(x);
      return x;
    };
  const clCtl = new Map(S.map((x) => [x, x.ctl > 0 ? x.ctl : 0]));
  for (const sc of S)
    sc.m.chains.forEach((ch, li) => {
      if (!ch.length) return;
      const rs = ch.map((ci) => scCardRect(sc, ci)),
        surf = scSurf(sc);
      const wpt = (ci) => {
        const [x, y, w, h] = sc.m.cardR[ci];
        return surf.world((x + w / 2) / sc.m.RX, 1 - (y + h / 2) / sc.m.RY);
      };
      P.push({
        parts: [{ s: sc, li, chain: ch }],
        bb: rs.reduce(rUnion),
        first: wpt(ch[0]),
        last: wpt(ch[ch.length - 1]),
      });
    });
  if (scene.joint)
    for (;;) {
      let best = null;
      for (let i = 0; i < P.length; i++)
        for (let j = i + 1; j < P.length; j++) {
          const A = P[i],
            B = P[j];
          if (A.parts.some((pa) => B.parts.some((pb) => pa.s === pb.s))) continue; // внутри экрана — раскладка калькулятора
          const ra = find(A.parts[0].s),
            rb = find(B.parts[0].s),
            ca = clCtl.get(ra),
            cb = clCtl.get(rb);
          if (ra !== rb && ca && cb && ca !== cb) continue; // экраны вручную на разных контроллерах
          const u = rUnion(A.bb, B.bb),
            ar = rArea(u);
          if (ar > lim) continue;
          // перемычка по сцене (м): берём короткую сторону; длиннее предела — не объединяем
          const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 1000;
          const jump = Math.min(d3(A.last, B.first), d3(B.last, A.first));
          if (jump > SC_MAX_JUMP) continue;
          const waste = ar - rArea(A.bb) - rArea(B.bb);
          // сначала ближние экраны, при равной перемычке — меньше пустоты в прямоугольнике
          if (!best || jump < best.jump - 0.3 || (Math.abs(jump - best.jump) <= 0.3 && waste < best.waste))
            best = { i, j, u, waste, jump };
        }
      if (!best) break;
      const A = P[best.i],
        B = P[best.j];
      // какой кусок первым — тот, где перемычка короче
      const dAB = Math.hypot(A.last[0] - B.first[0], A.last[1] - B.first[1], A.last[2] - B.first[2]),
        dBA = Math.hypot(B.last[0] - A.first[0], B.last[1] - A.first[1], B.last[2] - A.first[2]);
      const [X, Y] = dAB <= dBA ? [A, B] : [B, A];
      P[best.i] = { parts: X.parts.concat(Y.parts), bb: best.u, first: X.first, last: Y.last };
      P.splice(best.j, 1);
      const ra = find(A.parts[0].s),
        rb = find(B.parts[0].s);
      if (ra !== rb) {
        root.set(rb, ra);
        clCtl.set(ra, clCtl.get(ra) || clCtl.get(rb));
      }
    }
  P.forEach((p) => {
    p.area = rArea(p.bb);
    p.load = p.area / port;
    p.over = p.area > port;
    p.near = !p.over && p.load > 1 - RESERVE + 1e-9;
    p.shared = p.parts.length > 1;
  });
  // кластеры
  const cl = new Map();
  for (const sc of S) {
    const r0 = find(sc);
    if (!cl.has(r0)) cl.set(r0, { screens: [], ports: [], px: 0, ctl: clCtl.get(r0) || 0 });
    const c = cl.get(r0);
    c.screens.push(sc);
    c.px += sc.m.pixels;
  }
  for (const p of P) cl.get(find(p.parts[0].s)).ports.push(p);
  return { ports: P, clusters: [...cl.values()], port, lim };
}
function scCtrlSpec(name, bits10) {
  const c = SC_ALL_CTRL().find((x) => x[1] === name);
  if (!c) return null;
  const [grp, nm, maxPx0, ports, maxW, maxH] = c;
  return { grp, name: nm, ports, maxW, maxH, cap: Math.min(maxPx0, ports * (bits10 ? PORT_10BIT : PORT_8BIT)) };
}
// экраны делятся между контроллерами целиком (кластером, если у них общие порты)
function scAssign(spec, sp) {
  const units = [];
  const unit = (i) => {
    while (units.length <= i) units.push({ cls: [], ports: 0, px: 0 });
    return units[i];
  };
  const alone = (c) =>
    c.ports.length <= spec.ports &&
    c.px <= spec.cap &&
    c.screens.every((x) => x.m.RX <= spec.maxW && x.m.RY <= spec.maxH);
  const fits = (u, c) => u.ports + c.ports.length <= spec.ports && u.px + c.px <= spec.cap;
  const put = (u, c) => {
    u.cls.push(c);
    u.ports += c.ports.length;
    u.px += c.px;
  };
  for (const c of sp.clusters) if (c.ctl > 0) put(unit(c.ctl - 1), c);
  const auto = sp.clusters.filter((c) => !(c.ctl > 0)).sort((a, b) => b.ports.length - a.ports.length || b.px - a.px);
  for (const c of auto) {
    let u = units.find((x) => fits(x, c));
    if (!u) u = unit(units.length);
    put(u, c);
  }
  const order = new Map(scene.screens.map((x, i) => [x, i]));
  units.forEach((u) => {
    u.list = u.cls.flatMap((c) => c.screens).sort((a, b) => order.get(a) - order.get(b));
    // порты по порядку экранов, внутри экрана — по его порядку
    u.portList = u.cls
      .flatMap((c) => c.ports)
      .sort((a, b) => order.get(a.parts[0].s) - order.get(b.parts[0].s) || a.parts[0].li - b.parts[0].li);
    u.over = u.ports > spec.ports || u.px > spec.cap;
    u.big = u.cls.filter((c) => !alone(c)).flatMap((c) => c.screens.map((x) => x.name));
  });
  return { spec, units, ok: units.every((u) => !u.over && !u.big.length) && units.every((u) => u.list.length) };
}
function scPlan(sp) {
  const t10 = sp && scLimit().b10;
  if (!sp) return null;
  let plan = null;
  if (scene.model && scene.model !== "auto") {
    const spec = scCtrlSpec(scene.model, t10);
    if (spec) plan = scAssign(spec, sp);
  }
  if (!plan) {
    let best = null;
    for (const c of SC_ALL_CTRL()) {
      const p = scAssign(scCtrlSpec(c[1], t10), sp);
      if (!p.ok) continue;
      const key = [p.units.length, p.spec.ports * p.units.length];
      if (!best || key[0] < best.key[0] || (key[0] === best.key[0] && key[1] < best.key[1])) best = { p, key };
    }
    plan = best ? best.p : null;
  }
  // номера портов и быстрый поиск «экран + его порт → порт контроллера»
  scene.portMap = new Map();
  if (plan)
    plan.units.forEach((u, i) =>
      u.portList.forEach((p, k) => {
        p.unit = i + 1;
        p.num = k + 1;
        p.parts.forEach((pa) => scene.portMap.set(pa.s.id + "|" + pa.li, p));
      }),
    );
  return plan;
}
// пересчёт портов сцены и контроллеров (после любого изменения экранов или холста)
function scRecalc() {
  scene.sp = scBuildPorts();
  scene.plan = scPlan(scene.sp);
}
const portTxt = (a, b) => (a === b ? `П${a}` : `П${a}–${b}`);
function numsTxt(nums) {
  // 1,2,3,5 → П1–3, П5
  const out = [];
  let a = null,
    b = null;
  for (const n of nums.slice().sort((x, y) => x - y)) {
    if (a !== null && n === b + 1) b = n;
    else {
      if (a !== null) out.push(portTxt(a, b));
      a = b = n;
    }
  }
  if (a !== null) out.push(portTxt(a, b));
  return out.join(", ");
}
// какие порты контроллера у экрана; общие отмечаем
function scScreenPorts(sc) {
  if (!scene.plan) return "";
  const ps = [...new Set([...scene.portMap.entries()].filter(([k]) => k.startsWith(sc.id + "|")).map(([, p]) => p))];
  const own = ps.filter((p) => !p.shared).map((p) => p.num),
    sh = ps.filter((p) => p.shared).map((p) => p.num);
  return [own.length ? numsTxt(own) : "", sh.length ? "общий " + numsTxt(sh) : ""].filter(Boolean).join(" + ");
}
// длина перемычки между экранами по прямой, м
function scJumper(pa, pb) {
  const pt = (part, idx) => {
    const sc = part.s,
      [x, y, w, h] = sc.m.cardR[part.chain[idx]];
    return scSurf(sc).world((x + w / 2) / sc.m.RX, 1 - (y + h / 2) / sc.m.RY);
  };
  const a = pt(pa, pa.chain.length - 1),
    b = pt(pb, 0);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 1000;
}

// глобальный номер порта: k-й порт экрана s → №контроллера и порт на нём
function scGPort(sc, k) {
  const p = scene.portMap && scene.portMap.get(sc.id + "|" + (k - 1));
  if (p && p.unit) return { unit: p.unit, port: p.num, multi: scene.plan.units.length > 1, p };
  return { unit: 1, port: k, multi: false, p: null };
}
const scPortLabel = (gp) => (gp.multi ? `№${gp.unit}·П${gp.port}` : `П${gp.port}`);
const scPortCol = (gp) => portColor(gp.port + (gp.unit - 1) * 5);
// зоны карт по портам на текстуре экрана. back — вид сзади: те же места, буквы зеркалим, чтобы читались сзади
function scDrawPorts(g, s, tw, th, back) {
  const m = s.m;
  if (!m.cardR || !m.cardR.length) return;
  const k = tw / m.RX;
  const txt = (t, x, y, font, fill) => {
    g.save();
    g.translate(x, y);
    if (back) g.scale(-1, 1);
    g.font = font;
    g.fillStyle = fill;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(t, 0, 0);
    g.restore();
  };
  m.chains.forEach((chain, pi) => {
    const gp = scGPort(s, pi + 1),
      over = gp.p ? gp.p.over : m.portOver[pi],
      col = over ? "#B42318" : scPortCol(gp);
    for (const ci of chain) {
      const [x, y, w, h] = m.cardR[ci];
      g.globalAlpha = back ? 0.92 : 0.2;
      g.fillStyle = col;
      g.fillRect(x * k, y * k, w * k, h * k);
      g.globalAlpha = 1;
      g.strokeStyle = back ? "rgba(10,16,24,.7)" : col;
      g.lineWidth = back ? 1.4 : 1.6;
      g.strokeRect(x * k + 0.75, y * k + 0.75, w * k - 1.5, h * k - 1.5);
    }
    // «змейка» по картам с бегущим сигналом
    const pts = chain.map((ci) => {
      const [x, y, w, h] = m.cardR[ci];
      return [(x + w / 2) * k, (y + h / 2) * k];
    });
    if (pts.length > 1) {
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.lineJoin = "round";
      g.strokeStyle = back ? "rgba(10,16,24,.85)" : col;
      g.lineWidth = back ? 2.4 : 2;
      g.stroke();
      if (scene.map && !FLOW_REDUCED) {
        g.save();
        g.setLineDash([5, 11]);
        g.lineDashOffset = flowOffset();
        g.strokeStyle = "rgba(255,255,255,.95)";
        g.lineWidth = 1.6;
        g.stroke();
        g.restore();
      }
    }
    // плашка порта на первой карте
    if (pts.length) {
      const lab = scPortLabel(gp),
        fs = Math.max(9, Math.min(14, th / 10));
      g.font = `600 ${fs}px IBM Plex Sans, sans-serif`;
      const bw = g.measureText(lab).width + fs;
      const [px, py] = pts[0];
      g.fillStyle = col;
      g.beginPath();
      if (g.roundRect) g.roundRect(px - bw / 2, py - fs * 0.8, bw, fs * 1.6, fs * 0.8);
      else g.rect(px - bw / 2, py - fs * 0.8, bw, fs * 1.6);
      g.fill();
      g.strokeStyle = "rgba(255,255,255,.9)";
      g.lineWidth = 1;
      g.stroke();
      txt(lab, px, py, `600 ${fs}px IBM Plex Sans, sans-serif`, "#fff");
    }
  });
  if (back) {
    // подпись экрана сзади
    const fs = Math.max(10, Math.min(tw / 12, th / 6, 30));
    txt(`${s.name} · вид сзади`, tw / 2, th - fs, `600 ${fs}px IBM Plex Sans, sans-serif`, "rgba(10,16,24,.85)");
  }
}
function scBackTexture(s) {
  const m = s.m,
    tw = Math.max(64, Math.min(1024, m.RX)),
    k = tw / m.RX,
    th = Math.max(16, Math.round(m.RY * k));
  if (!s._btex) s._btex = document.createElement("canvas");
  const c = s._btex;
  if (c.width !== tw || c.height !== th) {
    c.width = tw;
    c.height = th;
  }
  const g = c.getContext("2d");
  g.fillStyle = "#8E99A6";
  g.fillRect(0, 0, tw, th);
  const gx = m.modRes[0] * k,
    gy = m.modRes[1] * k;
  if (gx >= 4 && gy >= 4) {
    g.strokeStyle = "rgba(60,72,86,.35)";
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 1; i < m.mx; i++) {
      g.moveTo(i * gx, 0);
      g.lineTo(i * gx, th);
    }
    for (let j = 1; j < m.my; j++) {
      g.moveTo(0, j * gy);
      g.lineTo(tw, j * gy);
    }
    g.stroke();
  }
  if (scene.map) scDrawPorts(g, s, tw, th, true);
  return c;
}

// ---------- шаблоны сцен ----------
function sceneTemplate(id) {
  if (!lastResult) {
    toast("Сначала посчитайте центральный экран");
    return;
  }
  if (scene.screens.length > 1 && !confirm("Шаблон заменит экраны сцены. Центром станет активный экран. Продолжить?"))
    return;
  if (scene.on && lastResult) sceneCapture(lastResult);
  const centerP = buildParams(false),
    W = lastResult.W,
    H = lastResult.H;
  const keep = scene.screens[scene.active];
  // размеры должны быть кратны кабинету (или модулю) — иначе калькулятор не посчитает
  const cabD = CABINETS[cabinetSel.value],
    stepX = cabD ? cabD[0] : lastResult.m.size[0];
  const wingW = Math.max(stepX, Math.round((W * 0.3) / stepX) * stepX);
  const wingP = () => {
    const p = new URLSearchParams(centerP);
    p.set("w", String(wingW));
    p.delete("man");
    p.delete("hm");
    p.delete("cm");
    return p.toString();
  };
  const colP = () => {
    const p = new URLSearchParams();
    const bm = BMODS.find((x) => x.id === "in25") || BMODS[0];
    p.set("kind", "soft");
    p.set("mod", softName(bm));
    p.set("w", "2240");
    p.set("h", String(Math.max(160, Math.round(H / 160) * 160)));
    p.set("shape", "ring");
    p.set("dir", "convex"); // 7 модулей по 320 мм ≈ Ø 0,7 м
    p.set("card", cardModelSel.value);
    return p.toString();
  };
  const center = Object.assign(keep || scNewScreen("", null, "Центр"), { params: centerP.toString() });
  if (!keep || /^Экран/.test(center.name)) center.name = "Центр";
  center.pos = { x: 0, y: 0, z: 0, yaw: 0 };
  center.lock = false;
  center.ctl = 0;
  scene.screens = [center];
  const add = (name, params) => {
    const sc = scNewScreen(params, null, name);
    scene.screens.push(sc);
    return sc;
  };
  const wings = id === "wings" || id === "wingscols",
    cols = id === "cols" || id === "wingscols";
  let wl, wr, cl, cr;
  if (wings) {
    wl = add("Кулиса левая", wingP());
    wr = add("Кулиса правая", wingP());
  }
  if (cols) {
    cl = add("Колонна левая", colP());
    cr = add("Колонна правая", colP());
  }
  sceneRecomputeAll(0);
  // расстановка в зале
  const yaw = 20,
    gap = 400,
    rad = (yaw * Math.PI) / 180;
  let edge = W / 2 + gap;
  if (wings) {
    const ww = wl.m.W;
    wl.pos = { x: -(edge + (ww / 2) * Math.cos(rad)), y: 0, z: (ww / 2) * Math.sin(rad), yaw };
    wr.pos = { x: edge + (ww / 2) * Math.cos(rad), y: 0, z: (ww / 2) * Math.sin(rad), yaw: -yaw };
    edge += ww * Math.cos(rad) + 900;
  } else edge += 1100;
  if (cols) {
    const R = cl.m.R || 350;
    cl.pos = { x: -(edge + R), y: 0, z: wings ? 900 : 0, yaw: 0 };
    cr.pos = { x: edge + R, y: 0, z: wings ? 900 : 0, yaw: 0 };
  }
  scene.screens.forEach((x) => {
    x.cv = { x: 0, y: 0 };
  });
  scOptimize("area");
  $("scUndo").hidden = true;
  sceneLoadScreen(0);
  renderScene();
  sceneSave();
  toast("Шаблон готов — размеры кулис и колонн поправьте в калькуляторе");
}

// ---------- итоги и контроллер ----------
function sceneTotals() {
  const S = scene.screens.filter((s) => s.m);
  const t = {
    n: S.length,
    pixels: 0,
    ports: 0,
    portsOwn: 0,
    area: 0,
    cards: {},
    mods: {},
    bits10: false,
    near: [],
    over: [],
  };
  for (const s of S) {
    const m = s.m;
    t.pixels += m.pixels;
    t.portsOwn += m.ports;
    t.area += (m.W * m.H) / 1e6;
    t.cards[m.model] = (t.cards[m.model] || 0) + m.cards;
    t.mods[m.mod] = (t.mods[m.mod] || 0) + m.mx * m.my;
    if (m.bits === 10) t.bits10 = true;
  }
  const sp = scene.sp || { ports: [] };
  t.ports = sp.ports.length;
  const names = (p) => p.parts.map((pa) => pa.s.name).join(" → ");
  for (const p of sp.ports) {
    const lab = (p.num ? `П${p.num}` : "порт") + ` (${names(p)})`;
    if (p.over) t.over.push(lab);
    else if (p.near) t.near.push(lab);
  }
  t.shared = sp.ports.filter((p) => p.shared).length;
  t.bounds = scBounds();
  t.frame = scFrame();
  t.overlaps = scOverlaps();
  t.layArea = S.reduce((a, x) => a + LW(x) * LH(x), 0);
  t.scaled = S.filter(layScaled).map(
    (x) => `${x.name} (${Math.round((LW(x) / x.m.RX) * 100)}×${Math.round((LH(x) / x.m.RY) * 100)} %)`,
  );
  t.outside = S.filter((s) => !t.frame.auto && (s.cv.x + LW(s) > t.frame.w || s.cv.y + LH(s) > t.frame.h)).map(
    (s) => s.name,
  );
  return t;
}
function scControllers(t) {
  const res = [];
  for (const [grp, list] of [
    ["Асинхронные", ASYNC_CONTROLLERS],
    ["Синхронные", SYNC_CONTROLLERS],
  ])
    for (const [name, maxPx0, ports, maxW, maxH] of list) {
      const cap = Math.min(maxPx0, ports * (t.bits10 ? PORT_10BIT : PORT_8BIT));
      const why = [];
      if (t.ports > ports) why.push(`нужно ${t.ports} портов`);
      if (t.pixels > cap) why.push("мало пикселей");
      if (t.bounds.w > maxW || t.bounds.h > maxH) why.push(`холст больше ${fmt(maxW)}×${fmt(maxH)}`);
      // сколько таких нужно, если один не тянет (экраны делятся между контроллерами целиком)
      const k = why.length ? Math.max(Math.ceil(t.ports / ports), Math.ceil(t.pixels / cap)) : 1;
      res.push({ grp, name, ports, cap, ok: !why.length, why, k });
    }
  return res;
}

// ---------- отрисовка панели ----------
function renderScene() {
  const sec = $("sceneSec");
  if (!scene.on) {
    sec.hidden = true;
    $("scEdit").hidden = true;
    return;
  }
  sec.hidden = false;
  {
    const a0 = scene.screens[scene.active],
      ed = $("scEdit");
    ed.hidden = !a0;
    if (a0) {
      ed.innerHTML = "<i></i><span></span>";
      ed.firstChild.style.background = a0.color;
      ed.lastChild.textContent = `Ниже настраивается экран сцены «${a0.name}» — модуль, размер, карты и порты. Другие экраны — во вкладках сцены выше.`;
    }
  }
  // вкладки экранов
  const tabs = $("scTabs");
  tabs.innerHTML = "";
  if (!scene.screens.length) {
    tabs.innerHTML =
      '<span class="hint" style="color:var(--muted)">Посчитайте первый экран в калькуляторе ниже — он станет центральным экраном сцены.</span>';
  }
  scene.screens.forEach((s, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "sctab";
    b.setAttribute("aria-pressed", String(i === scene.active));
    const m = s.m;
    b.innerHTML = `<i style="background:${s.color}"></i><span class="n"></span><span class="d"></span>`;
    b.querySelector(".n").textContent = s.name;
    b.querySelector(".d").textContent = m
      ? `${fmt(m.RX)}×${fmt(m.RY)} · ${m.ports} ${plural(m.ports, ["порт", "порта", "портов"])}${m.shape === "arc" ? " · дуга" : m.shape === "ring" ? " · колонна" : ""}`
      : "—";
    if (m && (m.over || m.near)) b.classList.add(m.over ? "bad" : "warn");
    b.addEventListener("click", () => {
      if (i !== scene.active) {
        sceneCapture(lastResult);
        sceneLoadScreen(i);
        renderScene();
      }
    });
    tabs.append(b);
  });
  renderScRows();
  renderClipBar();
  $("scSizeBar").hidden = $("scSizeBar").hidden || scene.edit === "content";
  $("scMediaOff").hidden = !scene.clips.length && !scene.screens.some((x) => x.media);
  // активный экран: имя и место
  const a = scene.screens[scene.active];
  if (a) {
    if (document.activeElement !== $("scName")) $("scName").value = a.name;
    for (const k of ["x", "y", "z", "yaw"]) {
      const el = $("scPos_" + k);
      if (document.activeElement !== el) el.value = String(Math.round(a.pos[k]));
    }
    $("scActiveSw").style.background = a.color;
    $("scLock").checked = !!a.lock;
  }
  $("scDel").disabled = scene.screens.length <= 1;
  // итоги
  scRecalc();
  const t = sceneTotals();
  const dl = $("scTotals");
  dl.innerHTML = "";
  const row = (k, v, cls) => {
    const d = document.createElement("div");
    if (cls) d.className = cls;
    d.innerHTML = "<dt></dt><dd></dd>";
    d.firstChild.textContent = k;
    d.lastChild.textContent = v;
    dl.append(d);
  };
  row("Экранов", String(t.n));
  row("Пикселей", fmt(t.pixels));
  row("Площадь", fmtDec(t.area, 2) + " м²");
  row(
    "Холст",
    `${fmt(t.bounds.w)}×${fmt(t.bounds.h)} px` +
      (t.bounds.w * t.bounds.h ? ` · занято ${Math.round((t.layArea / (t.bounds.w * t.bounds.h)) * 100)} %` : ""),
  );
  row(
    "Порты RJ45",
    String(t.ports) +
      (t.shared ? ` (общих ${t.shared}; по экранам отдельно было бы ${t.portsOwn})` : "") +
      (t.bits10 ? " · есть 10 бит" : ""),
  );
  row(
    "Приёмные карты",
    Object.entries(t.cards)
      .map(([k, v]) => `${k} — ${fmt(v)}`)
      .join(", "),
  );
  row(
    "Модули",
    Object.entries(t.mods)
      .map(([k, v]) => `${k} — ${fmt(v)}`)
      .join(", "),
  );
  // предупреждения
  const w = $("scWarn");
  w.innerHTML = "";
  const warn = (cls, txt) => {
    const d = document.createElement("div");
    d.className = "scw " + cls;
    d.textContent = txt;
    w.append(d);
  };
  if (t.overlaps.length)
    warn(
      "bad",
      "На холсте экраны пересекаются: " +
        t.overlaps.map(([i, j]) => `${scene.screens[i].name} и ${scene.screens[j].name}`).join("; ") +
        ". Разведите их или нажмите «⚡ Оптимизировать».",
    );
  const miss = scMissingMedia();
  if (miss.length)
    warn(
      "warn",
      `Загрузите контент заново (файлы не сохраняются в сцене): ${miss.join(", ")}. Слой ждёт файл с тем же именем — место и размер сохранятся.`,
    );
  if (t.scaled.length)
    warn(
      "warn",
      `Слои с масштабом: ${t.scaled.join(", ")}. Медиасервер масштабирует контент; контроллер и порты считаются по родному разрешению экранов.`,
    );
  if (t.outside.length)
    warn(
      "bad",
      `Не влезают во вход ${t.frame.w}×${t.frame.h}: ${t.outside.join(", ")} — будет масштабирование или обрезка.`,
    );
  if (t.over.length) warn("bad", "Перегружен порт: " + t.over.join(", ") + ".");
  if (t.near.length)
    warn(
      "warn",
      "Порты без запаса (выше 90 %): " + t.near.join(", ") + ". Можно включить «Запас 10 %» в блоке контроллеров.",
    );
  if (!t.frame.auto && !t.outside.length && !t.overlaps.length)
    warn("ok", `Холст укладывается во вход ${t.frame.w}×${t.frame.h}.`);
  // контроллеры
  const cl = $("scCtrl");
  cl.innerHTML = "";
  const cs = scControllers(t);
  const okList = cs.filter((c) => c.ok);
  const bestAsync = okList.find((c) => c.grp === "Асинхронные"),
    bestSync = okList.find((c) => c.grp === "Синхронные");
  cs.sort((x, y) => y.ok - x.ok);
  for (const c of cs) {
    const li = document.createElement("li");
    li.className = c.ok ? "ok" : "bad";
    li.innerHTML = "<span class='n'></span><span class='s'></span>";
    li.firstChild.textContent = c.name + (c === bestAsync || c === bestSync ? " · оптимально" : "");
    li.lastChild.textContent = c.ok
      ? `✓ ${c.ports} портов`
      : c.k > 1 && c.k <= 4
        ? `✕ ${c.why.join(", ")} · ≈ ${c.k} шт.`
        : `✕ ${c.why.join(", ")}`;
    cl.append(li);
  }
  if (!okList.length)
    warn(
      "bad",
      "Один контроллер из списка всю сцену не тянет — смотрите, сколько нужно (≈ шт.). Экраны делятся между контроллерами целиком, порт не делится между экранами.",
    );
  // контроллеры сцены: модель и раскладка экранов по контроллерам
  const plan = scene.plan;
  const msel = $("scModel");
  if (!msel.options.length) {
    msel.add(new Option("Авто — меньше всего контроллеров", "auto"));
    for (const c of SC_ALL_CTRL()) msel.add(new Option(`${c[1]} · ${c[3]} портов`, c[1]));
  }
  msel.value = scene.model || "auto";
  const ub = $("scUnits");
  ub.innerHTML = "";
  if (!plan) {
    const d = document.createElement("div");
    d.className = "scw bad";
    d.textContent = "Ни одна модель не берёт самый большой экран целиком — его придётся делить между контроллерами.";
    ub.append(d);
  } else
    plan.units.forEach((u, i) => {
      const d = document.createElement("div");
      d.className = "scunit" + (u.over || u.big.length ? " bad" : "");
      const head = document.createElement("div");
      head.innerHTML = "<b></b> <span></span>";
      head.firstChild.textContent = `№${i + 1} · ${plan.spec.name}`;
      head.lastChild.textContent = `— портов ${u.ports} из ${plan.spec.ports}, ${fmtMillions(u.px)} из ${fmtMillions(plan.spec.cap)} px`;
      const bar = document.createElement("div");
      bar.className = "bar";
      bar.innerHTML = "<i></i>";
      bar.firstChild.style.width =
        Math.min(100, Math.round(Math.max(u.ports / plan.spec.ports, u.px / plan.spec.cap) * 100)) + "%";
      const ul = document.createElement("ul");
      for (const sc of u.list) {
        // свои порты экрана
        const own = u.portList.filter((p) => !p.shared && p.parts[0].s === sc).map((p) => p.num);
        if (!own.length) continue;
        const li = document.createElement("li");
        li.textContent = `${sc.name}: ${numsTxt(own)}${sc.ctl > 0 ? " (вручную)" : ""}`;
        ul.append(li);
      }
      for (const p of u.portList.filter((x) => x.shared)) {
        // общие порты — с перемычкой
        const li = document.createElement("li");
        const jumps = p.parts
          .slice(1)
          .map((pb, i) => fmtDec(scJumper(p.parts[i], pb), 1))
          .join(" + ");
        li.textContent = `П${p.num} общий · ${Math.round(p.load * 100)} %: ${p.parts.map((pa) => pa.s.name).join(" → ")} · перемычка ≈ ${jumps} м`;
        li.style.color = p.over ? "var(--bad)" : p.near ? "#8A4B00" : "";
        ul.append(li);
      }
      d.append(head, bar, ul);
      if (u.over) {
        const w2 = document.createElement("div");
        w2.style.color = "var(--bad)";
        w2.textContent = "Перегружен — уберите экран на другой контроллер.";
        d.append(w2);
      }
      if (u.big.length) {
        const w2 = document.createElement("div");
        w2.style.color = "var(--bad)";
        w2.textContent = `Не помещается в один ${plan.spec.name}: ${u.big.join(", ")}.`;
        d.append(w2);
      }
      ub.append(d);
    });
  // выбор контроллера у активного экрана
  const cs2 = $("scCtlSel"),
    nU = plan ? Math.max(plan.units.length, 1) : 1;
  cs2.innerHTML = "";
  cs2.add(new Option("Авто", "0"));
  for (let i = 1; i <= nU + 1; i++) cs2.add(new Option(i <= nU ? `№${i}` : `№${i} (новый)`, String(i)));
  if (a) cs2.value = String(a.ctl > 0 ? Math.min(a.ctl, nU + 1) : 0);
  $("scSum").value = sceneSummaryText(t, bestAsync, bestSync);
  // холст / 3D
  document
    .querySelectorAll("#scTabsView button")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === scene.tab)));
  $("scCanvasTools").hidden = scene.tab !== "canvas";
  $("sc3dTools").hidden = scene.tab !== "3d";
  if (scene.tab === "canvas") drawHolst();
  else draw3DScene();
}
function sceneSummaryText(t, ba, bs) {
  const L = [];
  if (scene.title) L.push(scene.title);
  L.push(`Сцена: ${t.n} ${plural(t.n, ["экран", "экрана", "экранов"])}, ${fmt(t.pixels)} px, ${fmtDec(t.area, 2)} м²`);
  for (const s of scene.screens)
    if (s.m) {
      const m = s.m,
        shape = m.shape === "arc" ? ", дуга" : m.shape === "ring" ? ", колонна" : "";
      L.push(
        `• ${s.name}: ${fmt(m.W)}×${fmt(m.H)} мм${shape}, ${fmt(m.RX)}×${fmt(m.RY)} px, ${m.mod}${m.rot ? " (верт. 90°)" : ""}, ${m.model} — ${m.cards} шт., портов ${m.ports}${m.near ? " (без запаса)" : ""}`,
      );
    }
  L.push(`Холст: ${fmt(t.bounds.w)}×${fmt(t.bounds.h)} px` + (t.frame.auto ? "" : `, вход ${t.frame.w}×${t.frame.h}`));
  L.push(`Порты RJ45 всего: ${t.ports}` + (t.shared ? ` (из них общих между экранами: ${t.shared})` : ""));
  L.push(
    `Приёмные карты: ${Object.entries(t.cards)
      .map(([k, v]) => `${k} — ${v} шт.`)
      .join(", ")}`,
  );
  const plan = scene.plan;
  if (plan && plan.units.length) {
    L.push(`Контроллеры: ${plan.units.length} × ${plan.spec.name}`);
    plan.units.forEach((u, i) => {
      L.push(`  №${i + 1}: ` + u.list.map((sc) => `${sc.name} (${scScreenPorts(sc)})`).join(", "));
      u.portList
        .filter((p) => p.shared)
        .forEach((p) =>
          L.push(
            `     П${p.num} общий: ${p.parts.map((pa) => pa.s.name).join(" → ")}, перемычка ≈ ${p.parts
              .slice(1)
              .map((pb, k) => fmtDec(scJumper(p.parts[k], pb), 1))
              .join(" + ")} м`,
          ),
        );
    });
  } else {
    const ctr = [ba, bs].filter(Boolean).map((c) => c.name);
    L.push(
      ctr.length
        ? `Контроллер: ${ctr.join(" или ")}`
        : "Контроллер: нужно несколько, самый большой экран не помещается в один",
    );
  }
  if (t.overlaps.length) L.push("⚠ На холсте есть пересечения экранов");
  return L.join("\n");
}

// ---------- холст: рисование и перетаскивание ----------
const scV = { k: 1, ox: 0, oy: 0, drag: null };
function scCanvasSize(cv, hCss) {
  const dpr = window.devicePixelRatio || 1,
    w = cv.clientWidth || 800;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(hCss * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(hCss * dpr);
    cv.style.height = hCss + "px";
  }
  return { w, h: hCss, dpr };
}
function drawHolst() {
  const cv = $("scHolst");
  $("sc3d").hidden = true;
  cv.hidden = false;
  const { w, h, dpr } = scCanvasSize(cv, 440);
  const ctx = cv.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = "#0E1319";
  ctx.fillRect(0, 0, w, h);
  const fr = scFrame(),
    b = scBounds();
  const W = Math.max(fr.w, b.w, 1),
    H = Math.max(fr.h, b.h, 1);
  const k = Math.min((w - 40) / W, (h - 50) / H);
  scV.k = k;
  scV.ox = (w - W * k) / 2;
  scV.oy = 30 + (h - 50 - H * k) / 2;
  const X = (x) => scV.ox + x * k,
    Y = (y) => scV.oy + y * k;
  // фон: слои контента (в режиме «Контент» — ярко)
  scene.frameNo++;
  const editC = scene.edit === "content";
  const src = scene.clips.some((c) => c.el && !c.hidden);
  if (fr.w && fr.h) drawHolstClips(ctx, X, Y, k, false);
  if (editC && src) {
    const comp = scComposite();
    if (comp) {
      ctx.globalAlpha = 0.95;
      ctx.drawImage(comp.c, X(0), Y(0), fr.w * k, fr.h * k);
      ctx.globalAlpha = 1;
    }
  }
  // рамка входа
  ctx.strokeStyle = "rgba(255,255,255,.55)";
  ctx.setLineDash([6, 5]);
  ctx.lineWidth = 1;
  ctx.strokeRect(X(0) + 0.5, Y(0) + 0.5, fr.w * k, fr.h * k);
  ctx.setLineDash([]);
  ctx.fillStyle = "rgba(255,255,255,.7)";
  ctx.font = "12px IBM Plex Sans, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(
    fr.auto ? `холст ${fmt(fr.w)}×${fmt(fr.h)} px` : `вход контроллера ${fmt(fr.w)}×${fmt(fr.h)} px`,
    X(0),
    Y(0) - 8,
  );
  const over = new Set(scOverlaps().flat());
  scene.screens.forEach((s, i) => {
    if (!s.m) return;
    const x = X(s.cv.x),
      y = Y(s.cv.y),
      ww = LW(s) * k,
      hh = LH(s) * k;
    if (!editC) {
      ctx.fillStyle = s.color + (src ? "66" : "CC");
      ctx.fillRect(x, y, ww, hh);
    } // в режиме «Контент» экраны — только рамки
    // сетка модулей, если не слишком мелко
    const gx = ww / s.m.mx,
      gy = hh / s.m.my; // модули в масштабе слоя
    if (gx >= 5 && gy >= 5) {
      ctx.strokeStyle = "rgba(255,255,255,.18)";
      ctx.beginPath();
      for (let c = 1; c < s.m.mx; c++) {
        ctx.moveTo(x + c * gx, y);
        ctx.lineTo(x + c * gx, y + hh);
      }
      for (let r = 1; r < s.m.my; r++) {
        ctx.moveTo(x, y + r * gy);
        ctx.lineTo(x + ww, y + r * gy);
      }
      ctx.stroke();
    }
    ctx.lineWidth = i === scene.active ? 3 : 1.5;
    ctx.strokeStyle = over.has(i) ? "#FF6B6B" : i === scene.active ? "#FFFFFF" : "rgba(255,255,255,.6)";
    ctx.strokeRect(x + 0.5, y + 0.5, ww - 1, hh - 1);
    ctx.lineWidth = 1;
    if (ww > 40 && hh > 24) {
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.font = "600 13px IBM Plex Sans, sans-serif";
      ctx.fillText((s.lock ? "🔒 " : "") + s.name, x + ww / 2, y + hh / 2 - 2, ww - 8);
      ctx.font = "11px IBM Plex Mono, monospace";
      ctx.fillText(`${LW(s)}×${LH(s)} · ${s.cv.x},${s.cv.y}`, x + ww / 2, y + hh / 2 + 14, ww - 8);
      if (layScaled(s)) {
        ctx.fillStyle = "#FFD43B";
        ctx.fillText(
          `экран ${s.m.RX}×${s.m.RY} · ${Math.round((LW(s) / s.m.RX) * 100)}×${Math.round((LH(s) / s.m.RY) * 100)} %`,
          x + ww / 2,
          y + hh / 2 + 28,
          ww - 8,
        );
      }
    }
  });
  if (!editC) drawHolstPorts(ctx, X, Y, k);
  if (editC) {
    drawHolstClips(ctx, X, Y, k, true);
    return;
  }
  // 8 ручек слоя (углы и середины сторон) и рамка-предпросмотр при перетаскивании
  const as = scene.screens[scene.active];
  if (as && as.m) {
    const rz = scV.drag && scV.drag.resize ? scV.drag : null;
    const pw = rz ? rz.pw : LW(as),
      ph = rz ? rz.ph : LH(as);
    const x = X(rz ? rz.L : as.cv.x),
      y = Y(rz ? rz.T : as.cv.y),
      ww = pw * k,
      hh = ph * k;
    if (rz) {
      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = "#FFD43B";
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, ww, hh);
      ctx.restore();
      const lab = `слой ${fmt(pw)} × ${fmt(ph)} px · ${Math.round((pw / as.m.RX) * 100)}×${Math.round((ph / as.m.RY) * 100)} %`;
      ctx.font = "600 12px IBM Plex Sans, sans-serif";
      const tw = ctx.measureText(lab).width + 10;
      ctx.fillStyle = "#FFD43B";
      ctx.fillRect(x + ww - tw, y + hh + 4, tw, 18);
      ctx.fillStyle = "#16202B";
      ctx.textAlign = "left";
      ctx.fillText(lab, x + ww - tw + 5, y + hh + 17);
    }
    ctx.fillStyle = "#FFFFFF";
    ctx.strokeStyle = "#16202B";
    ctx.lineWidth = 1.5;
    for (const fx of [0, 0.5, 1])
      for (const fy of [0, 0.5, 1]) {
        if (fx === 0.5 && fy === 0.5) continue;
        const hx = x + ww * fx,
          hy = y + hh * fy;
        ctx.beginPath();
        ctx.rect(hx - 5, hy - 5, 10, 10);
        ctx.fill();
        ctx.stroke();
      }
  }
}
function drawHolstPorts(ctx, X, Y, k) {
  const sp = scene.sp;
  if (!sp || !scene.map) return;
  for (const p of sp.ports) {
    const col = p.over ? "#FF6B6B" : scPortCol({ unit: p.unit || 1, port: p.num || 1 });
    const lb = p.parts
      .map((pa) => pa.chain.map((ci) => toLayer(pa.s, scCardRect(pa.s, ci))).reduce(rUnion))
      .reduce(rUnion);
    const x = X(lb.x0),
      y = Y(lb.y0),
      w = (lb.x1 - lb.x0) * k,
      h = (lb.y1 - lb.y0) * k;
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = p.shared ? 2.5 : 1.2;
    ctx.setLineDash(p.shared ? [7, 4] : [3, 3]);
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    ctx.setLineDash([]);
    // змейка карт порта
    ctx.beginPath();
    let started = false;
    for (const pa of p.parts)
      for (const ci of pa.chain) {
        const c = rCenter(toLayer(pa.s, scCardRect(pa.s, ci)));
        const px = X(c[0]),
          py = Y(c[1]);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else ctx.lineTo(px, py);
      }
    ctx.lineWidth = p.shared ? 2 : 1.2;
    ctx.stroke();
    if (w > 34 && h > 14) {
      const lab = `${p.unit && scene.plan && scene.plan.units.length > 1 ? "№" + p.unit + "·" : ""}П${p.num || "?"} ${Math.round(p.load * 100)}%`;
      ctx.font = "600 11px IBM Plex Sans, sans-serif";
      const tw = ctx.measureText(lab).width + 8;
      ctx.fillStyle = col;
      ctx.fillRect(x + 3, y + 3, tw, 15);
      ctx.fillStyle = "#fff";
      ctx.textAlign = "left";
      ctx.fillText(lab, x + 7, y + 14);
    }
    ctx.restore();
  }
}
// ручка слоя под курсором: n/s/e/w — стороны, их сочетания — углы; null — мимо
function scHandleAt(e) {
  const as = scene.screens[scene.active];
  if (!as || !as.m) return null;
  const cv = $("scHolst"),
    r = cv.getBoundingClientRect(),
    mx = e.clientX - r.left,
    my = e.clientY - r.top;
  const x0 = scV.ox + as.cv.x * scV.k,
    y0 = scV.oy + as.cv.y * scV.k,
    x1 = x0 + LW(as) * scV.k,
    y1 = y0 + LH(as) * scV.k,
    t = 7;
  const inX = mx >= x0 - t && mx <= x1 + t,
    inY = my >= y0 - t && my <= y1 + t;
  if (!inX || !inY) return null;
  const v = Math.abs(my - y0) <= t ? "n" : Math.abs(my - y1) <= t ? "s" : "";
  const h = Math.abs(mx - x0) <= t ? "w" : Math.abs(mx - x1) <= t ? "e" : "";
  // на маленьком слое края почти сливаются — берём ближний
  return v + h || null;
}
// Новый прямоугольник при перетаскивании ручки. d — исходный {x0, y0, w0, h0}, hd — ручка (n, se…),
// px/py — курсор в координатах холста, mods — {shiftKey, altKey}.
// o: snapX/snapY — к чему прилипают края, natW/natH — «родной» размер (1:1), th — радиус прилипания,
// clampZero — не уводить левый/верхний край за 0.
function resizeByHandle(d, hd, px, py, mods, o) {
  const MIN = 8,
    cx = d.x0 + d.w0 / 2,
    cy = d.y0 + d.h0 / 2;
  const snap = (v, list) => {
    for (const c of list) if (Math.abs(v - c) < o.th) return c;
    return v;
  };
  let L = d.x0,
    T = d.y0,
    R = d.x0 + d.w0,
    B = d.y0 + d.h0;
  if (hd.includes("e")) R = snap(px, o.snapX);
  if (hd.includes("w")) L = snap(px, o.snapX);
  if (hd.includes("s")) B = snap(py, o.snapY);
  if (hd.includes("n")) T = snap(py, o.snapY);
  if (mods.altKey) {
    // от центра: противоположный край зеркально
    if (hd.includes("e")) L = 2 * cx - R;
    if (hd.includes("w")) R = 2 * cx - L;
    if (hd.includes("s")) T = 2 * cy - B;
    if (hd.includes("n")) B = 2 * cy - T;
  }
  let w = Math.max(MIN, R - L),
    h = Math.max(MIN, B - T);
  if (mods.shiftKey) {
    // пропорции как были
    const ar = d.w0 / d.h0;
    if (hd === "n" || hd === "s") w = h * ar;
    else if (hd === "e" || hd === "w") h = w / ar;
    else if (w / d.w0 > h / d.h0) h = w / ar;
    else w = h * ar;
  }
  if (Math.abs(w - o.natW) < o.th) w = o.natW;
  if (Math.abs(h - o.natH) < o.th) h = o.natH;
  if (mods.altKey) {
    L = cx - w / 2;
    T = cy - h / 2;
  } else {
    // держим противоположную сторону (или центр при Shift на стороне)
    L = hd.includes("w") ? d.x0 + d.w0 - w : hd.includes("e") ? d.x0 : mods.shiftKey ? cx - w / 2 : d.x0;
    T = hd.includes("n") ? d.y0 + d.h0 - h : hd.includes("s") ? d.y0 : mods.shiftKey ? cy - h / 2 : d.y0;
  }
  if (o.clampZero) {
    if (L < 0) {
      if (hd.includes("w") || mods.altKey) w += L;
      L = 0;
    }
    if (T < 0) {
      if (hd.includes("n") || mods.altKey) h += T;
      T = 0;
    }
  }
  return { L: Math.round(L), T: Math.round(T), w: Math.max(MIN, Math.round(w)), h: Math.max(MIN, Math.round(h)) };
}
const HANDLE_CURSOR = {
  n: "ns-resize",
  s: "ns-resize",
  e: "ew-resize",
  w: "ew-resize",
  ne: "nesw-resize",
  sw: "nesw-resize",
  nw: "nwse-resize",
  se: "nwse-resize",
};
function scHit(e) {
  const cv = $("scHolst"),
    r = cv.getBoundingClientRect();
  const px = (e.clientX - r.left - scV.ox) / scV.k,
    py = (e.clientY - r.top - scV.oy) / scV.k;
  for (let i = scene.screens.length - 1; i >= 0; i--) {
    const s = scene.screens[i];
    if (!s.m) continue;
    if (px >= s.cv.x && px <= s.cv.x + LW(s) && py >= s.cv.y && py <= s.cv.y + LH(s)) return { i, px, py };
  }
  return { i: -1, px, py };
}
function scSnap(s, x, y) {
  const th = 10 / scV.k,
    xs = [0],
    ys = [0];
  const fr = scFrame();
  if (!fr.auto) {
    xs.push(fr.w - LW(s));
    ys.push(fr.h - LH(s));
  }
  for (const o of scene.screens)
    if (o !== s && o.m) {
      xs.push(o.cv.x, o.cv.x + LW(o), o.cv.x - LW(s), o.cv.x + LW(o) - LW(s));
      ys.push(o.cv.y, o.cv.y + LH(o), o.cv.y - LH(s), o.cv.y + LH(o) - LH(s));
    }
  const near = (v, list) => {
    let best = v,
      d = th;
    for (const c of list)
      if (Math.abs(c - v) < d) {
        d = Math.abs(c - v);
        best = c;
      }
    return best;
  };
  return { x: Math.max(0, Math.round(near(x, xs))), y: Math.max(0, Math.round(near(y, ys))) };
}
{
  const cv = $("scHolst");
  cv.addEventListener("pointerdown", (e) => {
    const hd = scHandleAt(e);
    if (hd) {
      // тянем за край — меняем размер активного экрана с шагом модуля/кабинета
      const as = scene.screens[scene.active];
      scV.drag = {
        resize: hd,
        i: scene.active,
        L: as.cv.x,
        T: as.cv.y,
        pw: LW(as),
        ph: LH(as),
        x0: as.cv.x,
        y0: as.cv.y,
        w0: LW(as),
        h0: LH(as),
        moved: false,
      };
      cv.setPointerCapture(e.pointerId);
      return;
    }
    const h = scHit(e);
    if (h.i < 0) return;
    const s = scene.screens[h.i];
    scV.drag = { i: h.i, dx: h.px - s.cv.x, dy: h.py - s.cv.y, moved: false };
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener("pointermove", (e) => {
    const h = scHit(e);
    if (scV.drag && scV.drag.resize) {
      const d = scV.drag,
        as = scene.screens[d.i];
      // прилипание: края соседних слоёв, начало холста, края входа; размер — к 1:1
      const fr = scFrame(),
        xs = [0],
        ys = [0];
      if (!fr.auto) {
        xs.push(fr.w);
        ys.push(fr.h);
      }
      for (const o of scene.screens)
        if (o !== as && o.m) {
          xs.push(o.cv.x, o.cv.x + LW(o));
          ys.push(o.cv.y, o.cv.y + LH(o));
        }
      const q = resizeByHandle(d, d.resize, h.px, h.py, e, {
        snapX: xs,
        snapY: ys,
        natW: as.m.RX,
        natH: as.m.RY,
        th: 8 / scV.k,
        clampZero: true,
      });
      d.L = q.L;
      d.T = q.T;
      d.pw = q.w;
      d.ph = q.h;
      d.moved = d.pw !== d.w0 || d.ph !== d.h0 || d.L !== d.x0 || d.T !== d.y0;
      drawHolst();
      return;
    }
    const hd = !scV.drag && scHandleAt(e);
    cv.style.cursor = hd ? HANDLE_CURSOR[hd] : scV.drag ? "grabbing" : h.i >= 0 ? "grab" : "default";
    if (!scV.drag) return;
    const s = scene.screens[scV.drag.i];
    const p = scSnap(s, h.px - scV.drag.dx, h.py - scV.drag.dy);
    if (p.x !== s.cv.x || p.y !== s.cv.y) {
      s.cv = p;
      scV.drag.moved = true;
      scRecalc();
      drawHolst();
    }
  });
  const up = () => {
    if (!scV.drag) return;
    const d = scV.drag;
    scV.drag = null;
    if (d.resize) {
      if (d.moved) {
        const sc = scene.screens[d.i];
        sc.cv = { x: d.L, y: d.T };
        scSetLayer(sc, d.pw, d.ph);
      } else drawHolst();
      return;
    }
    if (!d.moved && d.i !== scene.active) {
      sceneCapture(lastResult);
      sceneLoadScreen(d.i);
    }
    renderScene();
    sceneSave();
  };
  cv.addEventListener("pointerup", up);
  cv.addEventListener("pointercancel", up);
}

// ---------- пиксельная карта PNG ----------
function scPixelMapCanvas(maxSide) {
  const fr = scFrame(),
    W = fr.w,
    H = fr.h;
  if (!W || !H) return null;
  const k = maxSide ? Math.min(1, maxSide / Math.max(W, H)) : 1;
  if (W * k > 16384 || H * k > 16384 || W * H * k * k > 200e6) return null;
  const cv = document.createElement("canvas");
  cv.width = Math.round(W * k);
  cv.height = Math.round(H * k);
  const ctx = cv.getContext("2d");
  ctx.scale(k, k);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  for (const s of scene.screens) {
    if (!s.m) continue;
    const { x, y } = s.cv,
      w = LW(s),
      h = LH(s),
      mw = w / s.m.mx,
      mh = h / s.m.my;
    ctx.fillStyle = s.color;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
    // сетка модулей и шахматка для контроля
    for (let c = 0; c < s.m.mx; c++)
      for (let r = 0; r < s.m.my; r++)
        if ((c + r) % 2) {
          ctx.fillStyle = "rgba(0,0,0,.18)";
          ctx.fillRect(x + c * mw, y + r * mh, mw, mh);
        }
    ctx.strokeStyle = "rgba(255,255,255,.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 1; c < s.m.mx; c++) {
      ctx.moveTo(x + c * mw + 0.5, y);
      ctx.lineTo(x + c * mw + 0.5, y + h);
    }
    for (let r = 1; r < s.m.my; r++) {
      ctx.moveTo(x, y + r * mh + 0.5);
      ctx.lineTo(x + w, y + r * mh + 0.5);
    }
    ctx.stroke();
    // диагонали и круг — видно искажение пропорций
    ctx.strokeStyle = "rgba(255,255,255,.35)";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y + h);
    ctx.moveTo(x + w, y);
    ctx.lineTo(x, y + h);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + w / 2, y + h / 2, Math.min(w, h) * 0.45, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    const fs = Math.max(10, Math.min(w / 10, h / 6, 72));
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `600 ${fs}px IBM Plex Sans, Arial, sans-serif`;
    ctx.fillText(s.name, x + w / 2, y + h / 2 - fs * 0.6, w - 8);
    ctx.font = `${fs * 0.6}px IBM Plex Mono, monospace`;
    ctx.fillText(`${w}×${h} px · X ${x} Y ${y}`, x + w / 2, y + h / 2 + fs * 0.5, w - 8);
    if (layScaled(s)) ctx.fillText(`→ экран ${s.m.RX}×${s.m.RY}`, x + w / 2, y + h / 2 + fs * 1.3, w - 8);
  }
  return cv;
}
function scPixelMap() {
  const fr = scFrame(),
    W = fr.w,
    H = fr.h;
  if (!W || !H) return;
  const cv = scPixelMapCanvas(0);
  if (!cv) {
    toast(`Холст ${fmt(W)}×${fmt(H)} слишком большой для картинки в браузере`);
    return;
  }
  cv.toBlob((blob) => {
    if (!blob) {
      toast("Не получилось собрать картинку");
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `pixel-map_${W}x${H}.png`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }, "image/png");
}

// ---------- 3D сцены ----------
function scTexture(s) {
  const base = scTextureBase(s);
  if (!scene.map || !s.m.cardR || !s.m.cardR.length) return base;
  if (!s._ftex) s._ftex = document.createElement("canvas");
  const c = s._ftex;
  if (c.width !== base.width || c.height !== base.height) {
    c.width = base.width;
    c.height = base.height;
  }
  const g = c.getContext("2d");
  g.drawImage(base, 0, 0);
  scDrawPorts(g, s, c.width, c.height, false);
  return c;
}
function scTextureBase(s) {
  const m = s.m,
    tw = Math.max(64, Math.min(1024, m.RX)),
    k = tw / m.RX,
    th = Math.max(16, Math.round(m.RY * k));
  if (!s._tex) s._tex = document.createElement("canvas");
  const c = s._tex;
  if (c.width !== tw || c.height !== th) {
    c.width = tw;
    c.height = th;
    s._texKey = null;
  }
  const g = c.getContext("2d");
  // 1) свой контент экрана  2) слои контента на холсте — экран берёт прямоугольник своего слоя
  if (s.media && s.media.el && clReady(s.media.el)) {
    scDrawOwnMedia(g, s, tw, th);
    s._texKey = null;
    return c;
  }
  const comp = scComposite();
  if (comp) {
    g.fillStyle = "#000";
    g.fillRect(0, 0, tw, th);
    g.drawImage(comp.c, s.cv.x * comp.k, s.cv.y * comp.k, LW(s) * comp.k, LH(s) * comp.k, 0, 0, tw, th); // слой → экран (с масштабом, как в Resolume)
    s._texKey = null;
    return c;
  }
  if (s._texKey === `${tw}|${th}|${s.color}|${s.name}`) return c;
  s._texKey = `${tw}|${th}|${s.color}|${s.name}`;
  const grd = g.createLinearGradient(0, 0, tw, th);
  grd.addColorStop(0, s.color);
  grd.addColorStop(1, "#0B1016");
  g.fillStyle = grd;
  g.fillRect(0, 0, tw, th);
  const gx = m.modRes[0] * k,
    gy = m.modRes[1] * k;
  if (gx >= 4 && gy >= 4) {
    g.strokeStyle = "rgba(255,255,255,.22)";
    g.beginPath();
    for (let i = 1; i < m.mx; i++) {
      g.moveTo(i * gx, 0);
      g.lineTo(i * gx, th);
    }
    for (let j = 1; j < m.my; j++) {
      g.moveTo(0, j * gy);
      g.lineTo(tw, j * gy);
    }
    g.stroke();
  }
  g.fillStyle = "#fff";
  g.textAlign = "center";
  g.textBaseline = "middle";
  const fs = Math.max(10, Math.min(tw / 8, th / 4, 48));
  g.font = `600 ${fs}px IBM Plex Sans, sans-serif`;
  g.fillText(s.name, tw / 2, th / 2 - fs * 0.4, tw - 8);
  g.font = `${fs * 0.55}px IBM Plex Mono, monospace`;
  g.fillText(`${m.RX}×${m.RY}`, tw / 2, th / 2 + fs * 0.6, tw - 8);
  return c;
}
// точки поверхности экрана в мире (мм): u — доля по ширине 0…1, v — высота 0…1
function scSurf(s) {
  const m = s.m,
    W = m.W,
    H = m.H,
    P = s.pos,
    cy = Math.cos((P.yaw * Math.PI) / 180),
    sy = Math.sin((P.yaw * Math.PI) / 180);
  let n, pt;
  if (m.shape === "ring" && m.R > 0) {
    n = 48;
    const R = m.R;
    pt = (u, off = 0) => {
      const a = (u - 0.5) * 2 * Math.PI,
        r = R - off;
      return [r * Math.sin(a), r * Math.cos(a) - R];
    };
  } else if (m.shape === "arc" && m.R > 0 && m.theta > 0.001) {
    n = Math.max(8, Math.ceil((m.theta * 180) / Math.PI / 4));
    const R = m.R,
      th = m.theta,
      cc = m.dir === "convex" ? -1 : 1;
    pt = (u, off = 0) => {
      const a = (u - 0.5) * th;
      return [R * Math.sin(a) - off * Math.sin(a) * cc, cc * R * (1 - Math.cos(a)) - off * Math.cos(a)];
    };
  } else {
    n = 8;
    pt = (u, off = 0) => [(u - 0.5) * W, -off];
  }
  const world = (u, v, off = 0) => {
    const [lx, lz] = pt(u, off);
    return [P.x + lx * cy + lz * sy, P.y + v * H, P.z - lx * sy + lz * cy];
  };
  return { n, world };
}
function draw3DScene() {
  scene.frameNo++;
  const cv = $("sc3d");
  $("scHolst").hidden = true;
  cv.hidden = false;
  const { w, h, dpr } = scCanvasSize(cv, 460);
  const ctx = cv.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#EEF1F4");
  bg.addColorStop(1, "#DDE2E8");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  const S = scene.screens.filter((s) => s.m);
  if (!S.length) return;
  // границы сцены
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity,
    y1 = 0;
  for (const s of S) {
    const f = scSurf(s);
    for (let i = 0; i <= f.n; i++)
      for (const v of [0, 1]) {
        const p = f.world(i / f.n, v);
        x0 = Math.min(x0, p[0]);
        x1 = Math.max(x1, p[0]);
        z0 = Math.min(z0, p[2]);
        z1 = Math.max(z1, p[2]);
        y1 = Math.max(y1, p[1]);
      }
  }
  x0 = Math.min(x0, -800);
  const zS0 = z0; // контроллеры ставим от задней границы экранов
  const xP = x0 - 700,
    zP = z1; // человек — сбоку от сцены, на линии передних краёв
  // в кадр берём и человека, и контроллеры позади сцены
  const bx0 = xP - 300,
    bz0 = scene.map && scene.plan ? z0 - 2900 : z0;
  const T = [(bx0 + x1) / 2, y1 / 2, (bz0 + z1) / 2],
    span = Math.max(x1 - bx0, y1, z1 - bz0, 2000);
  // камера дальше и «длиннофокуснее»: при повороте ближний край не раздувается
  const cam = scene.cam,
    dist = (span * 2.0) / cam.zoom,
    f = Math.min(w, h * 1.8) * 0.9 * 1.6;
  const cyw = Math.cos(cam.yaw),
    syw = Math.sin(cam.yaw),
    cp = Math.cos(cam.pitch),
    sp = Math.sin(cam.pitch);
  const toCam = (p) => {
    const dx = p[0] - T[0],
      dy = p[1] - T[1],
      dz = p[2] - T[2];
    const x = dx * cyw - dz * syw,
      z = dx * syw + dz * cyw;
    const y = dy * cp - z * sp,
      zz = dy * sp + z * cp;
    return [x, y, dist - zz];
  };
  const proj = (c) => [
    w / 2 + (f * c[0]) / c[2] + (cam.panX || 0),
    h * 0.52 - (f * c[1]) / c[2] + (cam.panY || 0),
  ];
  // пол
  ctx.strokeStyle = "rgba(91,103,118,.18)";
  ctx.lineWidth = 1;
  const stepG = 1000,
    gx0 = Math.floor((x0 - 2000) / stepG) * stepG,
    gx1 = Math.ceil((x1 + 2000) / stepG) * stepG,
    gz0 = Math.floor((z0 - 3000) / stepG) * stepG,
    gz1 = Math.ceil((z1 + 4000) / stepG) * stepG;
  const line3 = (a, b) => {
    const A = toCam(a),
      B = toCam(b);
    if (A[2] < 50 || B[2] < 50) return;
    const p = proj(A),
      q = proj(B);
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(q[0], q[1]);
    ctx.stroke();
  };
  for (let x = gx0; x <= gx1; x += stepG) line3([x, 0, gz0], [x, 0, gz1]);
  for (let z = gz0; z <= gz1; z += stepG) line3([gx0, 0, z], [gx1, 0, z]);
  // полосы экранов
  const quads = [];
  for (const s of S) {
    const f2 = scSurf(s),
      tex = scTexture(s);
    let btex = null; // обратная сторона — один раз на экран за кадр
    for (let i = 0; i < f2.n; i++) {
      const u0 = i / f2.n,
        u1 = (i + 1) / f2.n;
      const c = [f2.world(u0, 1), f2.world(u1, 1), f2.world(u1, 0), f2.world(u0, 0)].map(toCam); // TL TR BR BL
      if (c.some((q) => q[2] < 50)) continue;
      const e1 = [c[1][0] - c[0][0], c[1][1] - c[0][1], c[1][2] - c[0][2]],
        e2 = [c[3][0] - c[0][0], c[3][1] - c[0][1], c[3][2] - c[0][2]];
      const nrm = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const vv = [-c[0][0], -c[0][1], dist * 0 - c[0][2] + 0]; // от точки к камере (камера в 0,0,0 по глубине)
      const front = nrm[0] * vv[0] + nrm[1] * vv[1] + nrm[2] * vv[2] > 0;
      // сетка точек полосы по высоте: перспектива учитывается на каждой клетке
      const NV = 6,
        col0 = [],
        col1 = [];
      for (let j = 0; j <= NV; j++) {
        const v = 1 - j / NV;
        col0.push(proj(toCam(f2.world(u0, v))));
        col1.push(proj(toCam(f2.world(u1, v))));
      }
      quads.push({
        s,
        tex: front ? tex : btex || (btex = scBackTexture(s)),
        u0,
        u1,
        col0,
        col1,
        NV,
        d: (c[0][2] + c[1][2] + c[2][2] + c[3][2]) / 4,
        front,
      });
    }
  }
  // контроллеры позади сцены и кабели к первой карте каждого порта
  if (scene.map && scene.plan) {
    const n = scene.plan.units.length,
      zc = zS0 - 2600;
    scene.plan.units.forEach((u, i) => {
      const cx = T[0] + (i - (n - 1) / 2) * 1100;
      const box = [
        [cx - 240, 0, zc - 160],
        [cx + 240, 0, zc - 160],
        [cx + 240, 0, zc + 160],
        [cx - 240, 0, zc + 160],
      ];
      const cb = box.map((p) => toCam(p)),
        ct = box.map((p) => toCam([p[0], 90, p[2]]));
      if ([...cb, ...ct].some((q) => q[2] < 50)) return;
      quads.push({
        kind: "ctrl",
        d: cb.reduce((a, q) => a + q[2], 0) / 4,
        b: cb.map(proj),
        t: ct.map(proj),
        label: `№${i + 1} ${scene.plan.spec.name}`,
        lp: proj(toCam([cx, 330, zc])),
      });
      let portIdx = 0;
      const cut = (P0, P1, nn, col) => {
        for (let k = 0; k < nn; k++) {
          const a2 = P0.map((v, j) => v + ((P1[j] - v) * k) / nn),
            b2 = P0.map((v, j) => v + ((P1[j] - v) * (k + 1)) / nn);
          const ca = toCam(a2),
            cb2 = toCam(b2);
          if (ca[2] < 50 || cb2[2] < 50) continue;
          quads.push({ kind: "cable", d: (ca[2] + cb2[2]) / 2 + 2, pts: [proj(ca), proj(cb2)], col });
        }
      };
      const cardW = (part, idx, off) => {
        const sc = part.s,
          m = sc.m,
          [x, y, w2, h2] = m.cardR[part.chain[idx]];
        return scSurf(sc).world((x + w2 / 2) / m.RX, 1 - (y + h2 / 2) / m.RY, off);
      };
      const footW = (part, idx) => {
        const sc = part.s,
          m = sc.m,
          [x, , w2] = m.cardR[part.chain[idx]];
        return scSurf(sc).world((x + w2 / 2) / m.RX, 0, 260);
      };
      for (const p of u.portList) {
        const col = p.over ? "#B42318" : scPortCol({ unit: p.unit, port: p.num });
        // кабели режем на куски, чтобы каждый кусок встал в сортировку по своей глубине (экраны его закрывают)
        const A0 = [cx + ((portIdx++ % 8) - 3.5) * 50, 90, zc + 160],
          first = p.parts[0];
        cut(A0, footW(first, 0), 8, col);
        cut(footW(first, 0), cardW(first, 0, 60), 4, col);
        // перемычки: с последней карты одного экрана на первую карту следующего — по полу
        for (let k = 1; k < p.parts.length; k++) {
          const pa = p.parts[k - 1],
            pb = p.parts[k];
          const e0 = cardW(pa, pa.chain.length - 1, 60),
            f0 = footW(pa, pa.chain.length - 1),
            f1 = footW(pb, 0),
            e1 = cardW(pb, 0, 60);
          cut(e0, f0, 4, col);
          cut(f0, f1, 10, col);
          cut(f1, e1, 4, col);
        }
      }
    });
  }
  // человек 1,75 м для масштаба — в общей сортировке, чтобы экраны могли его закрыть
  {
    const pf = [xP, 0, zP],
      foot = toCam(pf),
      head = toCam([pf[0], 1750, pf[2]]);
    if (foot[2] > 50 && head[2] > 50) quads.push({ kind: "person", d: foot[2], a: proj(foot), b: proj(head) });
  }
  quads.sort((a, b) => b.d - a.d);
  for (const q of quads) {
    if (q.kind === "person") {
      const a = q.a,
        b = q.b,
        hh = a[1] - b[1];
      ctx.fillStyle = "#4B5563";
      ctx.beginPath();
      ctx.arc(b[0], b[1] + hh * 0.07, hh * 0.07, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(b[0] - hh * 0.09, b[1] + hh * 0.16, hh * 0.18, hh * 0.84);
      ctx.fillStyle = "#5B6776";
      ctx.font = "11px IBM Plex Sans, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("1,75 м", b[0], b[1] - 6);
      continue;
    }
    if (q.kind === "cable") {
      ctx.save();
      ctx.beginPath();
      q.pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.lineJoin = "round";
      ctx.strokeStyle = q.col;
      ctx.lineWidth = 2;
      ctx.stroke();
      if (!FLOW_REDUCED) {
        ctx.setLineDash([5, 11]);
        ctx.lineDashOffset = flowOffset();
        ctx.strokeStyle = "rgba(255,255,255,.95)";
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      ctx.restore();
      continue;
    }
    if (q.kind === "ctrl") {
      const P2 = (arr, fill) => {
        ctx.beginPath();
        arr.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = "rgba(0,0,0,.3)";
        ctx.stroke();
      };
      for (let i = 0; i < 4; i++) P2([q.b[i], q.b[(i + 1) % 4], q.t[(i + 1) % 4], q.t[i]], "#2E3946");
      P2(q.t, "#4B5868");
      ctx.fillStyle = "#16202B";
      ctx.font = "600 11px IBM Plex Sans, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(q.label, q.lp[0], q.lp[1]);
      continue;
    }
    drawTexQuad(ctx, q, dpr);
  }
  scAnimKick();
  // подписи и активный экран
  ctx.font = "600 12px IBM Plex Sans, sans-serif";
  ctx.textAlign = "center";
  for (const s of S) {
    const f2 = scSurf(s),
      top = toCam(f2.world(0.5, 1));
    if (top[2] < 50) continue;
    const p = proj([top[0], top[1] + 0, top[2]]);
    ctx.fillStyle = s === scene.screens[scene.active] ? "#16202B" : "#5B6776";
    ctx.fillText(s.name + (s.pos.y ? ` · низ ${fmtDec(s.pos.y / 1000, 2)} м` : ""), p[0], p[1] - 8);
  }
}
{
  const cv = $("sc3d");
  let d = null;
  cv.addEventListener("contextmenu", (e) => e.preventDefault());
  cv.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0 && e.button !== 2) return;
    const mode = e.pointerType === "mouse" && e.button === 2 ? "pan" : "rotate";
    if (mode === "pan") e.preventDefault();
    d = {
      x: e.clientX,
      y: e.clientY,
      yaw: scene.cam.yaw,
      pitch: scene.cam.pitch,
      panX: scene.cam.panX || 0,
      panY: scene.cam.panY || 0,
      mode,
    };
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener("pointermove", (e) => {
    if (!d) return;
    if (d.mode === "pan") {
      scene.cam.panX = d.panX + e.clientX - d.x;
      scene.cam.panY = d.panY + e.clientY - d.y;
    } else {
      scene.cam.yaw = d.yaw + (e.clientX - d.x) * 0.006;
      scene.cam.pitch = clamp(d.pitch + (e.clientY - d.y) * 0.004, -0.2, 1.2);
    }
    draw3DScene();
  });
  const up = () => {
    d = null;
  };
  cv.addEventListener("pointerup", up);
  cv.addEventListener("pointercancel", up);
  cv.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      scene.cam.zoom = clamp(scene.cam.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12), 0.3, 6);
      draw3DScene();
    },
    { passive: false },
  );
  cv.addEventListener("dblclick", () => {
    scene.cam = { yaw: -0.35, pitch: 0.18, zoom: 1, panX: 0, panY: 0 };
    draw3DScene();
  });
}
// Текстура на полосу экрана: клетки по высоте, каждая — два треугольника (mediaTri) со своим
// аффинным отображением. Так края не «ступенькой» при повороте и нет швов на стыках.
function drawTexQuad(ctx, q, dpr) {
  const img = q.tex,
    tw = img.width,
    th = img.height,
    x0 = q.u0 * tw,
    x1 = q.u1 * tw;
  for (let j = 0; j < q.NV; j++) {
    const y0 = (j / q.NV) * th,
      y1 = ((j + 1) / q.NV) * th;
    const A = q.col0[j],
      B = q.col1[j],
      C = q.col1[j + 1],
      D = q.col0[j + 1]; // TL TR BR BL
    mediaTri(ctx, img, A, B, C, [x0, y0], [x1, y0], [x1, y1]);
    mediaTri(ctx, img, A, C, D, [x0, y0], [x1, y1], [x0, y1]);
  }
}
// бегущий сигнал в 3D сцены
let scAnimT = null;
function scAnimKick() {
  if (!scAnimT && scene.map && !FLOW_REDUCED) scAnimT = setTimeout(scAnimLoop, 50);
}
function scAnimLoop() {
  scAnimT = null;
  if (
    !scene.on ||
    scene.tab !== "3d" ||
    !scene.map ||
    FLOW_REDUCED ||
    document.hidden ||
    (scHasVideo() && !scene.paused)
  )
    return;
  draw3DScene();
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && scene.on && scene.tab === "3d") scAnimKick();
});
