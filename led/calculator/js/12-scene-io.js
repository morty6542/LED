// PDF, сохранение и загрузка сцены, ссылки, запуск
// Часть калькулятора LED-экранов. Файлы подключаются по порядку номеров и работают в общей области видимости.

// ---------- PDF-спецификация (через печать браузера → «Сохранить как PDF») ----------
function scenePdf() {
  if (lastResult) sceneCapture(lastResult);
  const t = sceneTotals(),
    plan = scene.plan,
    S = scene.screens.filter((s) => s.m);
  if (!S.length) {
    toast("В сцене нет посчитанных экранов");
    return;
  }
  // картинки: холст и 3D
  const pm = scPixelMapCanvas(1800),
    pmUrl = pm ? pm.toDataURL("image/png") : "";
  const prevTab = scene.tab;
  scene.tab = "3d";
  draw3DScene();
  let d3 = "";
  try {
    d3 = $("sc3d").toDataURL("image/png");
  } catch (_) {}
  scene.tab = prevTab;
  renderScene();
  const e = (x) => esc(String(x));
  const shape = (m) => (m.shape === "arc" ? "дуга" : m.shape === "ring" ? "колонна" : "плоский");
  const ctlOf = (s) => {
    if (!plan) return "—";
    const i = plan.units.findIndex((u) => u.list.includes(s));
    if (i < 0) return "—";
    return `№${i + 1}, ${scScreenPorts(s)}`;
  };
  const rows = S.map(
    (s) =>
      `<tr><td><i style="background:${s.color}"></i>${e(s.name)}</td><td>${fmt(s.m.W)}×${fmt(s.m.H)}</td><td>${shape(s.m)}</td><td>${fmt(s.m.RX)}×${fmt(s.m.RY)}</td><td>${e(s.m.mod + (s.m.rot ? " (верт. 90°)" : ""))}</td><td>${fmt(s.m.mx * s.m.my)}</td><td>${e(s.m.model)} × ${s.m.cards}</td><td>${s.m.ports}${s.m.near ? " ⚠" : ""}</td><td>${e(ctlOf(s))}</td><td>${s.cv.x}, ${s.cv.y}</td></tr>`,
  ).join("");
  const units = plan
    ? plan.units
        .map(
          (u, i) =>
            `<li><b>№${i + 1} ${e(plan.spec.name)}</b> — портов ${u.ports} из ${plan.spec.ports}, ${e(fmtMillions(u.px))} px: ${u.list.map((sc) => `${e(sc.name)} (${e(scScreenPorts(sc))})`).join(", ")}${u.portList
              .filter((p) => p.shared)
              .map(
                (p) =>
                  `<br>П${p.num} общий: ${p.parts.map((pa) => e(pa.s.name)).join(" → ")}, перемычка ≈ ${p.parts
                    .slice(1)
                    .map((pb, k) => fmtDec(scJumper(p.parts[k], pb), 1))
                    .join(" + ")} м`,
              )
              .join("")}</li>`,
        )
        .join("")
    : "<li>Самый большой экран не помещается в один контроллер.</li>";
  const warns = [];
  if (t.overlaps.length) warns.push("На холсте есть пересечения экранов.");
  if (t.outside.length) warns.push(`Не влезают во вход ${t.frame.w}×${t.frame.h}: ${t.outside.join(", ")}.`);
  if (t.near.length) warns.push(`Порты без запаса: ${t.near.join(", ")}.`);
  if (t.over.length) warns.push(`Перегружены порты: ${t.over.join(", ")}.`);
  const date = new Date().toLocaleDateString("ru-RU");
  const html = `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>${e(scene.title || "Спецификация сцены")}</title><style>
    @page { size: A4; margin: 12mm; }
    body { font: 11px/1.45 "IBM Plex Sans", "Segoe UI", Arial, sans-serif; color: #16202B; margin: 0; }
    h1 { font-size: 20px; margin: 0 0 2px; } h2 { font-size: 13px; margin: 16px 0 6px; }
    .sub { color: #5B6776; margin-bottom: 10px; }
    table { width: 100%; border-collapse: collapse; } th, td { border: 1px solid #CBD2DA; padding: 4px 6px; text-align: left; vertical-align: top; }
    th { background: #F1F3F6; font-weight: 600; font-size: 10px; }
    td i { display: inline-block; width: 9px; height: 9px; border-radius: 2px; margin-right: 5px; vertical-align: -1px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .tot { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; } .tot div { border: 1px solid #CBD2DA; border-radius: 4px; padding: 5px 7px; } .tot b { display: block; font-size: 13px; }
    img { max-width: 100%; border: 1px solid #CBD2DA; border-radius: 4px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .warn { background: #FFF4E5; color: #8A4B00; padding: 6px 8px; border-radius: 4px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .pb { break-before: page; } ul { margin: 0; padding-left: 18px; } .foot { margin-top: 14px; color: #5B6776; font-size: 9px; }
  </style></head><body>
    <h1>${e(scene.title || "Спецификация сцены")}</h1>
    <div class="sub">Сцена из ${t.n} ${plural(t.n, ["экрана", "экранов", "экранов"])} · ${date}</div>
    <div class="tot"><div>Пикселей<b>${fmt(t.pixels)}</b></div><div>Площадь<b>${fmtDec(t.area, 2)} м²</b></div><div>Холст<b>${fmt(t.bounds.w)}×${fmt(t.bounds.h)}</b></div><div>Порты RJ45<b>${t.ports}</b></div></div>
    <h2>Экраны</h2>
    <table><thead><tr><th>Экран</th><th>Размер, мм</th><th>Форма</th><th>Разрешение</th><th>Модуль</th><th>Модулей</th><th>Приёмные карты</th><th>Портов</th><th>Контроллер, порты</th><th>На холсте X, Y</th></tr></thead><tbody>${rows}</tbody></table>
    <h2>Оборудование</h2>
    <table><tbody>
      <tr><th>Приёмные карты</th><td>${Object.entries(t.cards)
        .map(([k, v]) => `${e(k)} — ${fmt(v)} шт.`)
        .join(", ")}</td></tr>
      <tr><th>Модули</th><td>${Object.entries(t.mods)
        .map(([k, v]) => `${e(k)} — ${fmt(v)} шт.`)
        .join(", ")}</td></tr>
      <tr><th>Контроллеры</th><td>${plan ? `${plan.units.length} × ${e(plan.spec.name)}` : "—"}<ul>${units}</ul></td></tr>
      <tr><th>Вход / холст</th><td>${t.frame.auto ? "по холсту" : `${t.frame.w}×${t.frame.h}`} · холст ${fmt(t.bounds.w)}×${fmt(t.bounds.h)} px, занято ${t.bounds.w * t.bounds.h ? Math.round((t.pixels / (t.bounds.w * t.bounds.h)) * 100) : 0} %</td></tr>
    </tbody></table>
    ${warns.length ? `<h2>Обратите внимание</h2><div class="warn">${warns.map(e).join("<br>")}</div>` : ""}
    ${d3 ? `<h2>Вид сцены</h2><img src="${d3}" alt="3D сцены">` : ""}
    ${pmUrl ? `<h2 class="pb">Пиксельная карта (холст ${fmt(t.frame.w)}×${fmt(t.frame.h)} px)</h2><img src="${pmUrl}" alt="Пиксельная карта">` : ""}
    <div class="foot">Расчёт предварительный. Порты — по правилу прямоугольника, 650 000 px на порт при 8 битах. Фактическую раскладку проверьте в NovaLCT / VNNOX.</div>
  </body></html>`;
  const fr = document.createElement("iframe");
  fr.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.append(fr);
  const doc = fr.contentDocument;
  doc.open();
  doc.write(html);
  doc.close();
  const go = () => {
    try {
      fr.contentWindow.focus();
      fr.contentWindow.print();
    } catch (_) {
      toast("Не удалось открыть печать");
    }
    setTimeout(() => fr.remove(), 60000);
  };
  const imgs = [...doc.images];
  let left = imgs.length;
  if (!left) setTimeout(go, 50);
  else
    imgs.forEach((im) => {
      if (im.complete) {
        if (--left === 0) setTimeout(go, 50);
      } else
        im.onload = im.onerror = () => {
          if (--left === 0) setTimeout(go, 50);
        };
    });
  toast("Откроется печать — выберите «Сохранить как PDF»");
}

// ---------- сохранение: браузер, файл, ссылка ----------
function sceneExport() {
  return {
    v: 1,
    on: scene.on,
    a: scene.active,
    in: scene.input,
    t: scene.title || "",
    mdl: scene.model || "auto",
    j: scene.joint ? 1 : 0,
    r: scene.reserve ? 1 : 0,
    s: scene.screens.map((s) => ({
      n: s.name,
      c: s.color,
      p: s.params,
      pos: s.pos,
      cv: s.cv,
      l: s.lock ? 1 : 0,
      k: s.ctl || 0,
      lay: s.lay || undefined,
      md: s.media ? { n: s.media.name, t: s.media.type, f: s.media.fit } : undefined,
    })),
    cl: scene.clips.map((c) => ({ n: c.name, t: c.type, x: c.x, y: c.y, w: c.w, h: c.h, hd: c.hidden ? 1 : 0 })),
  };
}
function sceneImport(d) {
  if (!d || d.v !== 1 || !Array.isArray(d.s) || !d.s.length) return false;
  scene.screens = d.s
    .filter((x) => x && typeof x.p === "string")
    .map((x) => ({
      id: scSeq++,
      name: String(x.n || "Экран").slice(0, 60),
      color: /^#[0-9A-Fa-f]{6}$/.test(x.c) ? x.c : SC_COLORS[0],
      params: x.p,
      m: null,
      pos: {
        x: +(x.pos && x.pos.x) || 0,
        y: +(x.pos && x.pos.y) || 0,
        z: +(x.pos && x.pos.z) || 0,
        yaw: +(x.pos && x.pos.yaw) || 0,
      },
      cv: { x: Math.max(0, Math.round(+(x.cv && x.cv.x) || 0)), y: Math.max(0, Math.round(+(x.cv && x.cv.y) || 0)) },
      lock: !!x.l,
      ctl: Math.max(0, Math.min(50, Math.round(+x.k || 0))),
      lay: x.lay && x.lay.w > 0 && x.lay.h > 0 ? { w: Math.round(x.lay.w), h: Math.round(x.lay.h) } : null,
      media:
        x.md && x.md.n
          ? {
              name: String(x.md.n).slice(0, 120),
              type: x.md.t === "vid" ? "vid" : "img",
              fit: ["contain", "cover", "stretch", "pixel"].includes(x.md.f) ? x.md.f : "contain",
              el: null,
            }
          : null,
    }));
  scene.title = String(d.t || "").slice(0, 80);
  $("scTitle").value = scene.title;
  allVideos().forEach((v) => v.pause());
  scene.clips = Array.isArray(d.cl)
    ? d.cl
        .filter((c) => c && c.n)
        .map((c) => ({
          id: clSeq++,
          name: String(c.n).slice(0, 120),
          type: c.t === "vid" ? "vid" : "img",
          el: null,
          x: Math.round(+c.x || 0),
          y: Math.round(+c.y || 0),
          w: Math.max(8, Math.round(+c.w || 100)),
          h: Math.max(8, Math.round(+c.h || 100)),
          hidden: !!c.hd,
        }))
    : [];
  scene.clipSel = null;
  scene.joint = d.j !== 0;
  scene.reserve = d.r === 1;
  $("scJoint").checked = scene.joint;
  $("scReserve").checked = scene.reserve;
  scene.model =
    typeof d.mdl === "string" && (d.mdl === "auto" || SC_ALL_CTRL().some((c) => c[1] === d.mdl)) ? d.mdl : "auto";
  if (!scene.screens.length) return false;
  scene.input = SC_INPUTS.some((q) => q[0] === d.in) ? d.in : "auto";
  $("scInput").value = scene.input;
  scene.on = true;
  sceneRecomputeAll(Number.isInteger(d.a) ? d.a : 0);
  sceneEnable(true);
  return true;
}
let scSaveT = null;
function sceneSave() {
  clearTimeout(scSaveT);
  scSaveT = setTimeout(() => {
    try {
      localStorage.setItem(SC_STORE, JSON.stringify(sceneExport()));
    } catch (_) {}
  }, 300);
}
const b64e = (str) =>
  btoa(unescape(encodeURIComponent(str)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const b64d = (str) => decodeURIComponent(escape(atob(str.replace(/-/g, "+").replace(/_/g, "/"))));
function sceneFromHash(v) {
  try {
    return sceneImport(JSON.parse(b64d(v)));
  } catch (_) {
    return false;
  }
}

// ---------- кнопки ----------
$("sceneToggle").addEventListener("click", () => {
  if (!scene.on) sceneEnable(true);
});
$("modeSingle").addEventListener("click", () => {
  if (scene.on) sceneEnable(false);
});
$("scAdd").addEventListener("click", () => sceneAdd("new"));
$("scDup").addEventListener("click", () => sceneAdd("dup"));
$("scMirror").addEventListener("click", () => sceneAdd("mirror"));
$("scDel").addEventListener("click", () => {
  const s = scene.screens[scene.active];
  if (s && confirm(`Удалить «${s.name}» из сцены?`)) sceneRemove(scene.active);
});
$("scName").addEventListener("input", () => {
  const s = scene.screens[scene.active];
  if (!s) return;
  s.name = $("scName").value.slice(0, 60) || "Экран";
  s._texKey = null;
  renderScene();
  sceneSave();
});
for (const k of ["x", "y", "z", "yaw"])
  $("scPos_" + k).addEventListener("input", () => {
    const s = scene.screens[scene.active];
    if (!s) return;
    const v = parseNum($("scPos_" + k).value);
    if (!Number.isFinite(v)) return;
    s.pos[k] = k === "yaw" ? clamp(v, -360, 360) : clamp(v, -100000, 100000);
    if (scene.tab === "3d") draw3DScene();
    sceneSave();
  });
$("scLine").addEventListener("click", sceneLineUp);
$("scInput").addEventListener("change", () => {
  scene.input = $("scInput").value;
  renderScene();
  sceneSave();
});
$("scPack").addEventListener("click", () => scOptimize($("scOptMode").value));
$("scUndo").addEventListener("click", () => {
  if (!scUndoCv) return;
  const S = scene.screens.filter((s) => s.m);
  S.forEach((s, i) => {
    if (scUndoCv[i]) s.cv = scUndoCv[i];
  });
  scUndoCv = null;
  $("scUndo").hidden = true;
  renderScene();
  sceneSave();
});
$("scLock").addEventListener("change", () => {
  const s = scene.screens[scene.active];
  if (s) {
    s.lock = $("scLock").checked;
    renderScene();
    sceneSave();
  }
});
$("scCtlSel").addEventListener("change", () => {
  const s = scene.screens[scene.active];
  if (s) {
    s.ctl = Number($("scCtlSel").value) || 0;
    renderScene();
    sceneSave();
  }
});
$("scModel").addEventListener("change", () => {
  scene.model = $("scModel").value;
  scene.screens.forEach((s) => {
    s.ctl = 0;
  });
  renderScene();
  sceneSave();
});
$("scTitle").addEventListener("input", () => {
  scene.title = $("scTitle").value.slice(0, 80);
  $("scSum").value = sceneSummaryText(sceneTotals());
  sceneSave();
});
$("scTpl").addEventListener("change", () => {
  const v = $("scTpl").value;
  $("scTpl").value = "";
  if (v) sceneTemplate(v);
});
$("scPdf").addEventListener("click", scenePdf);
$("scCntMinus").addEventListener("click", () => scSetCount(scene.screens.length - 1));
$("scCntPlus").addEventListener("click", () => scSetCount(scene.screens.length + 1));
$("scCount").addEventListener("change", () => scSetCount(parseNum($("scCount").value)));
for (const id of ["scCvX", "scCvY"])
  $(id).addEventListener("change", () => {
    const a = scene.screens[scene.active];
    if (!a) return;
    const v = parseNum($(id).value);
    if (!(v >= 0)) {
      renderScene();
      return;
    }
    a.cv = id === "scCvX" ? { x: Math.round(v), y: a.cv.y } : { x: a.cv.x, y: Math.round(v) };
    renderScene();
    sceneSave();
  });
pairApply([$("scPxW"), $("scPxH")], () => {
  const w = parseNum($("scPxW").value),
    h = parseNum($("scPxH").value),
    a = scene.screens[scene.active];
  if (a && a.m && w > 0 && h > 0) scSetLayer(a, w, h);
  else renderScene();
});
$("scLay11").addEventListener("click", () => {
  const a = scene.screens[scene.active];
  if (a && a.m) scSetLayer(a, a.m.RX, a.m.RY);
});
// чистый лист: убираем экраны, настройки сцены и экран в калькуляторе. Текущая сцена уходит в «прошлую» — её можно вернуть
function sceneClear() {
  const n = scene.screens.filter((x) => x.m).length;
  if (
    n &&
    !confirm(
      `Очистить сцену (${n} ${plural(n, ["экран", "экрана", "экранов"])})?\nЕё можно будет вернуть из списка «Прошлые сцены».`,
    )
  )
    return;
  if (n) scHistPush(sceneExport());
  allVideos().forEach((v) => v.pause());
  Object.assign(scene, {
    screens: [],
    active: 0,
    input: "auto",
    title: "",
    model: "auto",
    joint: true,
    reserve: false,
    clips: [],
    clipSel: null,
    edit: "screens",
    paused: false,
    blocked: false,
    sp: null,
    plan: null,
    portMap: new Map(),
    cam: { yaw: -0.35, pitch: 0.18, zoom: 1, panX: 0, panY: 0 },
  });
  $("scTitle").value = "";
  $("scInput").value = "auto";
  $("scJoint").checked = true;
  $("scReserve").checked = false;
  $("scOptW").value = "";
  $("scOptH").value = "";
  $("scMediaOff").hidden = true;
  $("scUndo").hidden = true;
  scUndoCv = null;
  try {
    history.replaceState(null, "", location.pathname + location.search);
  } catch (_) {}
  // калькулятор — тоже с нуля
  scene.clearing = true;
  try {
    resetCalcState();
    setKind("std");
    $("clear").click();
  } finally {
    scene.clearing = false;
  }
  renderScene();
  sceneSave();
  scPrevBtn();
  toast("Сцена очищена — посчитайте первый экран в калькуляторе ниже");
}
$("scClear").addEventListener("click", sceneClear);
$("scPrev").addEventListener("change", () => {
  const i = $("scPrev").value;
  if (i === "") return;
  const x = scHistLoad()[Number(i)];
  $("scPrev").value = "";
  if (!x) return;
  const n = scene.screens.filter((q) => q.m).length;
  if (n && !confirm("Открыть прошлую сцену? Текущая уйдёт в список прошлых.")) return;
  if (n) scHistPush(sceneExport());
  const d = JSON.parse(JSON.stringify(x.d));
  d.on = true;
  if (sceneImport(d)) {
    scPrevBtn();
    toast("Прошлая сцена открыта");
  } else toast("Не удалось открыть прошлую сцену");
});
$("scJoint").addEventListener("change", () => {
  scene.joint = $("scJoint").checked;
  renderScene();
  sceneSave();
});
$("scReserve").addEventListener("change", () => {
  scene.reserve = $("scReserve").checked;
  renderScene();
  sceneSave();
});
$("scMapBtn").addEventListener("click", () => {
  scene.map = !scene.map;
  $("scMapBtn").setAttribute("aria-pressed", String(scene.map));
  draw3DScene();
});
$("scBackBtn").addEventListener("click", () => {
  const back = Math.cos(scene.cam.yaw) < 0;
  scene.cam.yaw = back ? -0.35 : Math.PI - 0.35;
  $("scBackBtn").textContent = back ? "Вид сзади" : "Вид спереди";
  draw3DScene();
});
$("scPng").addEventListener("click", scPixelMap);
document.querySelectorAll("#scTabsView button").forEach((b) =>
  b.addEventListener("click", () => {
    scene.tab = b.dataset.v;
    renderScene();
  }),
);
$("scCopy").addEventListener("click", () => {
  const t = $("scSum").value;
  navigator.clipboard.writeText(t).then(
    () => toast("Итог сцены скопирован"),
    () => {
      $("scSum").select();
      toast("Выделено — скопируйте Ctrl+C");
    },
  );
});
$("scLink").addEventListener("click", () => {
  if (lastResult) sceneCapture(lastResult);
  const h = "scene=" + b64e(JSON.stringify(sceneExport()));
  const url = location.origin + location.pathname + "#" + h;
  try {
    history.replaceState(null, "", "#" + h);
  } catch (_) {}
  navigator.clipboard.writeText(url).then(
    () => toast("Ссылка на сцену скопирована"),
    () => toast("Ссылка — в адресной строке"),
  );
});
$("scSave").addEventListener("click", () => {
  if (lastResult) sceneCapture(lastResult);
  const blob = new Blob([JSON.stringify(sceneExport(), null, 1)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "scene.json";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
});
$("scOpen").addEventListener("change", (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  file.text().then((t) => {
    let d = null;
    try {
      d = JSON.parse(t);
    } catch (_) {}
    if (!sceneImport(d)) toast("Это не файл сцены");
    else toast("Сцена открыта");
  });
  e.target.value = "";
});
SC_INPUTS.forEach(([v, t]) => $("scInput").add(new Option(t, v)));
window.addEventListener("resize", () => {
  if (scene.on) renderScene();
});

// калькулятор пересчитал экран → обновляем активный экран сцены
onResult((r) => sceneCapture(r));

// Сброс настроек экрана к умолчаниям (перед загрузкой другого экрана сцены)
function resetCalcState() {
  modRotated = false;
  wiring.mode = null;
  wiring.snake = "h";
  wiring.safe = false;
  wiring.mapSide = "front";
  wiring.hubMap = {};
  wiring.manual = false;
  wiring.assign = null;
  wiring.key = null;
  wiring.sel = -1;
  document
    .querySelectorAll("#snakeSeg button")
    .forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.v === "h")));
  document
    .querySelectorAll("#safeSeg button")
    .forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.v === "0")));
  document
    .querySelectorAll("#mapSideSeg button")
    .forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.v === "front")));
  if (wiring.bits !== 8) setBits(8);
  cardModelSel.value = RECEIVING_CARDS[RECEIVING_CARDS.length - 1][0];
  bstate.angle = null;
  bstate.alpha = null;
  bstate.custom = { rIn: NaN, rOut: NaN };
  bstate.margin = 20;
  bstate.thick = 0;
  bstate.ringRef = "screen";
  for (const id of ["crIn", "crOut", "bMargin", "bThick"]) $(id).value = "";
}
// Строка параметров → экран в калькуляторе
function applyParams(p, opts = {}) {
  if (opts.reset) resetCalcState();
  if (p.get("kind")) setKind(p.get("kind"));
  modRotated = p.get("rot") === "1";
  if (p.get("mod") && MODULES[p.get("mod")]) {
    moduleSel.value = p.get("mod");
  }
  syncOrientUI();
  fillCabinets();
  if (p.get("cab")) cabinetSel.value = p.get("cab");
  else if (bstate.kind === "std") cabinetSel.value = "";
  if (p.get("shape")) bstate.shape = p.get("shape");
  if (p.get("dir")) {
    if (bstate.shape === "ring") bstate.dirRing = p.get("dir");
    else bstate.dirArc = p.get("dir");
  }
  if (p.get("ang")) bstate.angle = Number(p.get("ang"));
  if (p.get("alp")) bstate.alpha = Number(p.get("alp"));
  if (p.get("card") && RECEIVING_CARDS.some((c) => c[0] === p.get("card"))) cardModelSel.value = p.get("card");
  if (p.get("cm") && CARD_MODES.some((m) => m.id === p.get("cm"))) wiring.mode = p.get("cm");
  if (p.get("snake") === "v") {
    wiring.snake = "v";
    document
      .querySelectorAll("#snakeSeg button")
      .forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.v === "v")));
  }
  if (p.get("bits") === "10") setBits(10);
  if (p.get("safe") === "1") {
    wiring.safe = true;
    document
      .querySelectorAll("#safeSeg button")
      .forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.v === "1")));
  }
  if (p.get("mside") === "back") {
    wiring.mapSide = "back";
    document
      .querySelectorAll("#mapSideSeg button")
      .forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.v === "back")));
  }
  if (p.get("hm"))
    for (const part of p.get("hm").split(";")) {
      const i = part.lastIndexOf(":");
      if (i < 0) continue;
      const k = part.slice(0, i),
        a = part
          .slice(i + 1)
          .split(".")
          .map(Number);
      const mm = /^([^|]+)\|(\d+)\|(\d+)x(\d+)$/.exec(k);
      if (!mm || a.length !== Number(mm[3]) * Number(mm[4]) || a.some((v) => !Number.isInteger(v) || v < 0)) continue;
      const nz = a.filter((v) => v);
      if (new Set(nz).size !== nz.length) continue; // без повторов
      wiring.hubMap[k] = a;
    }
  const num = (k) => {
    const v = parseNum(p.get(k));
    return Number.isFinite(v) && v >= 0 ? v : null;
  };
  if (num("bm") != null) {
    bstate.margin = clamp(num("bm"), 0, 500);
    $("bMargin").value = inStr(bstate.margin);
  }
  if (num("bt") != null) {
    bstate.thick = num("bt");
    $("bThick").value = inStr(bstate.thick);
  }
  if (p.get("ref") === "core") bstate.ringRef = "core";
  if (num("cri") != null) {
    bstate.custom.rIn = num("cri");
    $("crIn").value = inStr(bstate.custom.rIn);
  }
  if (num("cro") != null) {
    bstate.custom.rOut = num("cro");
    $("crOut").value = inStr(bstate.custom.rOut);
  }
  if (p.get("w") && p.get("h")) {
    GROUPS.mm.inputs[0].value = p.get("w");
    GROUPS.mm.inputs[1].value = p.get("h");
    setSource("mm");
  }
  notice = "";
  calculate();
  if (p.get("man") && wiring.grid) {
    const a = [];
    for (const t of p.get("man").split(".")) {
      const [v, n] = t.split("*").map(Number);
      for (let k = 0; k < (n || 1); k++) a.push(v);
    }
    if (a.length === wiring.grid.cards.length && a.every((v) => Number.isInteger(v) && v >= 1)) {
      wiring.assign = a;
      wiring.manual = true;
      refreshAll();
    }
  }
  if (!opts.noView && p.get("view")) setView(p.get("view"));
}

(function initStart() {
  if (location.hash.length > 1) {
    try {
      const p = new URLSearchParams(location.hash.slice(1));
      if (p.get("scene") && typeof sceneFromHash === "function" && sceneFromHash(p.get("scene"))) return;
      if (typeof sceneSuspend === "function") sceneSuspend();
      applyParams(p);
      if (mediaState.mode !== "off") tickMedia();
      return;
    } catch (_) {}
  }
  calculate();
})();
