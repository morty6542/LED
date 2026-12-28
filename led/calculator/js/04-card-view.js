// Карта и шлейфы: плата, разъёмы JH, перетаскивание шлейфов
// Часть калькулятора LED-экранов. Файлы подключаются по порядку номеров и работают в общей области видимости.

// =====================================================================
//  Карта и шлейфы: плата приёмной карты (как MRV412/MRV416), разъёмы JH
//  и шлейфы к модулям её блока. Сзади модули зеркальны схеме спереди.
// =====================================================================
const cvSel = $("cvSel");
function cardLabel(i) {
  const P = (wiring.ports || []).find((q) => q.idx.includes(i));
  return P ? { port: P.port, k: P.chain.indexOf(i) + 1, P } : { port: 0, k: 0, P: null };
}
function renderCardView() {
  const g = wiring.grid,
    r = lastResult,
    box = $("cardView");
  box.hidden = !g || !r;
  if (box.hidden) return;
  // список карт: по портам и по порядку в цепочке
  const order = [];
  (wiring.ports || []).forEach((P) => P.chain.forEach((i) => order.push(i)));
  const optKey = order.join(",") + "|" + g.model;
  if (cvSel.dataset.key !== optKey) {
    cvSel.innerHTML = "";
    for (const i of order) {
      const L = cardLabel(i);
      cvSel.add(new Option(`Порт ${L.port} · карта ${L.k}`, String(i)));
    }
    cvSel.dataset.key = optKey;
  }
  if (!order.includes(wiring.sel)) wiring.sel = order[0];
  cvSel.value = String(wiring.sel);
  const pos = order.indexOf(wiring.sel);
  $("cvPrev").disabled = pos <= 0;
  $("cvNext").disabled = pos >= order.length - 1;
  document
    .querySelectorAll("#cvSide button")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === wiring.side)));

  const c = g.cards[wiring.sel],
    m = r.m,
    cd = cardOf(g.model),
    per = cd.per;
  const mw = Math.round(c.w / m.res[0]),
    mh = Math.round(c.h / m.res[1]);
  const back = wiring.side === "back";
  const L = cardLabel(wiring.sel),
    P = L.P;
  const prev = P && L.k > 1 ? `карты ${L.port}·${L.k - 1}` : `порта ${L.port} контроллера`;
  const next = P && L.k < P.chain.length ? `на карту ${L.port}·${L.k + 1}` : "конец цепочки";
  const modeW = modeWidthFor(wiring.modeUsed, mw);
  const hmap = hubMapFor(g.model, modeW, mw, mh),
    hkey = hubKey(g.model, modeW, mw, mh),
    custom = !!wiring.hubMap[hkey];
  cv.ctx = { model: g.model, modeW, mw, mh, key: hkey };
  const used = hmap.filter((n) => n);
  const lost = mw * mh - used.length;
  $("cvInfo").innerHTML = "";
  const info = $("cvInfo");
  const b1 = document.createElement("b");
  b1.textContent = `Порт ${L.port} · карта ${L.k}`;
  info.append(b1);
  info.append(
    ` — ${g.model}, блок ${mw}×${mh} ${plural(mw * mh, ["модуль", "модуля", "модулей"])} (${fmt(c.w)}×${fmt(c.h)} px), занято разъёмов ${used.length} из ${per}. Вход: от ${prev}, выход: ${next}.`,
  );
  if (!g.blk.pxOk) {
    const w = document.createElement("span");
    w.style.color = "var(--bad)";
    w.textContent = ` Блок больше предела карты ${cd.maxW}×${cd.maxH} px!`;
    info.append(w);
  }
  if (custom) {
    const t = document.createElement("span");
    t.className = "manualtag";
    t.textContent = `порядок JH изменён вручную — для всех карт с блоком ${mw}×${mh}`;
    info.append(t);
  }
  $("cvReset").hidden = !custom;
  if (lost) {
    const w = document.createElement("span");
    w.style.color = "var(--bad)";
    w.textContent = ` ${lost} ${plural(lost, ["модулю", "модулям", "модулям"])} не хватает разъёма.`;
    info.append(w);
  }

  // ---- геометрия платы (по фото: разъёмы в два ряда под углом, RJ45 снизу) ----
  const n2 = per / 2,
    BW = 300,
    conStep = 52,
    BH = 130 + n2 * conStep + 30;
  const bx = 30,
    by = 40;
  const hubPos = (n) => {
    // центр разъёма JHn и сторона
    if (n <= n2) return { x: bx + 78, y: by + 70 + (n - 1) * conStep, side: "L" };
    return { x: bx + BW - 78, y: by + 70 + (per - n) * conStep, side: "R" };
  };
  // ---- модули ----
  const gx = bx + BW + 150,
    areaW = 430,
    areaH = Math.max(BH, 300);
  const msc = Math.min(areaW / (mw * m.size[0]), areaH / (mh * m.size[1]), 0.6);
  const MW = m.size[0] * msc,
    MH = m.size[1] * msc;
  const gy = by + Math.max(0, (BH - mh * MH) / 2);
  const W = gx + mw * MW + 40,
    H = Math.max(by + BH, gy + mh * MH) + 40;
  const out = [];
  out.push(
    `<defs><pattern id="cvH" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V8" stroke="#B42318" stroke-width="2" opacity=".45"/></pattern></defs>`,
  );
  // плата
  out.push(
    `<rect x="${bx}" y="${by}" width="${BW}" height="${BH}" rx="10" fill="#2E8B47" stroke="#1E5E30" stroke-width="2"/>`,
  );
  out.push(
    `<rect x="${bx + 8}" y="${by + 8}" width="${BW - 16}" height="${BH - 16}" rx="7" fill="none" stroke="#7CC48F" stroke-opacity=".35"/>`,
  );
  for (const [hx, hy] of [
    [bx + 16, by + 16],
    [bx + BW - 16, by + 16],
    [bx + 16, by + BH - 16],
    [bx + BW - 16, by + BH - 16],
  ])
    out.push(
      `<circle cx="${hx}" cy="${hy}" r="8" fill="#C9A548"/><circle cx="${hx}" cy="${hy}" r="4" fill="#F6F8FA"/>`,
    );
  // микросхемы и наклейка с моделью
  const cx0 = bx + BW / 2;
  out.push(`<rect x="${cx0 - 28}" y="${by + 60}" width="56" height="40" rx="3" fill="#1B1D1F"/>`);
  out.push(
    `<rect x="${cx0 - 34}" y="${by + 118}" width="68" height="44" rx="3" fill="#F4F4F2" stroke="#BFC3C7"/><text x="${cx0}" y="${by + 146}" text-anchor="middle" font-size="14" font-weight="600" fill="#16202B">${g.model}</text>`,
  );
  // RJ45 ×2 и питание
  const rjY = by + BH - 70;
  out.push(`<rect x="${cx0 - 56}" y="${rjY}" width="112" height="62" rx="4" fill="#B8BEC4" stroke="#8A9096"/>`);
  for (const [k, dx] of [
    [1, -28],
    [2, 28],
  ]) {
    out.push(
      `<rect x="${cx0 + dx - 20}" y="${rjY + 22}" width="40" height="32" rx="3" fill="#2B2F33"/><text x="${cx0 + dx}" y="${rjY + 16}" text-anchor="middle" font-size="12" font-weight="700" fill="#16202B">${k}</text>`,
    );
  }
  out.push(
    `<rect x="${bx + 40}" y="${by + BH - 58}" width="60" height="44" rx="3" fill="#1B1D1F"/><circle cx="${bx + 56}" cy="${by + BH - 36}" r="8" fill="#9AA0A6"/><circle cx="${bx + 84}" cy="${by + BH - 36}" r="8" fill="#9AA0A6"/><text x="${bx + 70}" y="${by + BH - 64}" text-anchor="middle" font-size="10" fill="#E8F5EC">5V  GND</text>`,
  );
  // стрелки вход/выход у RJ45
  out.push(
    `<text x="${cx0 - 34}" y="${by + BH + 22}" text-anchor="middle" font-size="12" font-weight="600" fill="#16202B">1 — вход</text>`,
  );
  out.push(
    `<text x="${cx0 + 40}" y="${by + BH + 22}" text-anchor="middle" font-size="12" font-weight="600" fill="#16202B">2 — выход</text>`,
  );

  // модули и шлейфы
  const hue = (n) => `hsl(${Math.round(((n - 1) * 360) / per)},62%,52%)`;
  const ribs = [];
  const usedSet = new Set(used);
  for (let sx = 0; sx < mw; sx++)
    for (let sy = 0; sy < mh; sy++) {
      const idx = sx * mh + sy,
        n = hmap[idx];
      const vx = back ? mw - 1 - sx : sx; // сзади — зеркально
      const x = gx + vx * MW,
        y = gy + sy * MH;
      if (!n) {
        out.push(
          `<g data-mod="${idx}" data-x="${x}" data-y="${y}" data-w="${MW}" data-h="${MH}"><rect x="${x + 2}" y="${y + 2}" width="${MW - 4}" height="${MH - 4}" rx="3" fill="#fff"/><rect x="${x + 2}" y="${y + 2}" width="${MW - 4}" height="${MH - 4}" rx="3" fill="url(#cvH)" stroke="#B42318"/><text x="${x + MW / 2}" y="${y + MH / 2 + 4}" text-anchor="middle" font-size="11" fill="#B42318">нет разъёма</text></g>`,
        );
        continue;
      }
      ribs.push({ n, x, y, idx });
    }
  // свободные разъёмы и сами разъёмы
  for (let n = 1; n <= per; n++) {
    const h = hubPos(n),
      on = usedSet.has(n),
      rot = h.side === "L" ? 32 : -32;
    out.push(
      `<g data-hub="${n}" data-drag="1" data-x="${h.x}" data-y="${h.y}" ${on ? `data-n="${n}"` : ""}><title>JH${n}${on ? "" : " — свободен"}: перетащите на модуль</title><g transform="translate(${h.x} ${h.y}) rotate(${rot})"><rect x="-44" y="-15" width="88" height="30" rx="3" fill="${on ? "#1B1D1F" : "#3A3F44"}"/><rect x="-36" y="-8" width="72" height="16" rx="2" fill="#2B2F33"/>` +
        Array.from(
          { length: 8 },
          (_, k) =>
            `<circle cx="${-31 + k * 8.9}" cy="-3" r="1.5" fill="#C9A548"/><circle cx="${-31 + k * 8.9}" cy="3" r="1.5" fill="#C9A548"/>`,
        ).join("") +
        `</g>`,
    );
    const lx = h.side === "L" ? bx - 4 : bx + BW + 4;
    out.push(
      `<text x="${lx}" y="${h.y + 4}" text-anchor="${h.side === "L" ? "end" : "start"}" font-size="11" font-weight="600" fill="${on ? hue(n) : "#9AA6B4"}">JH${n}</text></g>`,
    );
  }
  // шлейфы: плоский кабель с цветной жилой; идут под модулями к центру своего модуля
  for (const { n, x, y } of ribs) {
    const h = hubPos(n),
      col = hue(n);
    const ex = x + MW / 2,
      ey = y + MH / 2;
    const c1x = h.x + (h.side === "L" ? 60 : 110),
      c2x = Math.min(ex - 60, x - 70);
    const d = `M${h.x} ${h.y} C${c1x} ${h.y} ${c2x} ${ey} ${ex} ${ey}`;
    out.push(
      `<g data-n="${n}" data-rib="${n}" data-drag="1"><path d="${d}" fill="none" stroke="transparent" stroke-width="16"/><path d="${d}" fill="none" stroke="#3A4756" stroke-width="8" stroke-linecap="round" opacity=".85"/>` +
        `<path d="${d}" fill="none" stroke="#D5DAE0" stroke-width="6" stroke-linecap="round"/>` +
        `<path d="${d}" fill="none" stroke="${col}" stroke-width="2" stroke-linecap="round" transform="translate(0 -2)"/></g>`,
    );
  }
  for (const { n, x, y, idx } of ribs) {
    const col = hue(n);
    out.push(
      `<g data-n="${n}" data-mod="${idx}" data-drag="1" data-x="${x}" data-y="${y}" data-w="${MW}" data-h="${MH}"><title>JH${n} — перетащите на другой модуль или разъём</title><rect x="${x + 2}" y="${y + 2}" width="${MW - 4}" height="${MH - 4}" rx="3" fill="#fff"/>` +
        `<rect x="${x + 2}" y="${y + 2}" width="${MW - 4}" height="${MH - 4}" rx="3" fill="${col}" fill-opacity=".22" stroke="${col}" stroke-width="1.5"/>` +
        `<text x="${x + MW / 2}" y="${y + MH / 2 + 5}" text-anchor="middle" font-size="${Math.max(10, Math.min(15, MH * 0.3))}" font-weight="700" fill="${col}">JH${n}</text></g>`,
    );
  }
  out.push(
    `<rect x="${gx}" y="${gy}" width="${mw * MW}" height="${mh * MH}" fill="none" stroke="#3A4756" stroke-width="1.5"/>`,
  );
  out.push(
    `<text x="${gx + (mw * MW) / 2}" y="${gy - 12}" text-anchor="middle" font-size="12" fill="#5B6776">${back ? "модули сзади (зеркально схеме)" : "модули спереди"} · ${m.size[0]}×${m.size[1]} мм</text>`,
  );
  out.push(
    `<text x="${bx + BW / 2}" y="${by - 14}" text-anchor="middle" font-size="12" fill="#5B6776">${g.model} · ${per} разъёмов HUB75</text>`,
  );
  const svgC = $("cvSvg");
  svgC.setAttribute("viewBox", `0 0 ${Math.round(W)} ${Math.round(H)}`);
  svgC.innerHTML = out.join("");
  $("cvNote").textContent =
    "Перетащите шлейф, модуль или разъём на другой модуль (или разъём) — разъёмы поменяются местами, схема и 3D обновятся. Наведите — подсветится вся связка. По умолчанию нумерация с лица экрана строго подряд: столбец за столбцом, сверху вниз, без пропусков (Symmetrical, 3 ряда: JH1–3, затем JH4–6). Фактический порядок задаётся в NovaLCT / файле RCFG: у готовых кабинетов он заводской, сверяйте с конфигом.";
}
const cv = { ctx: null };
// Меняем разъёмы местами в карте блока. a, b — {mod: индекс модуля} или {hub: номер JH}
function applyHubSwap(a, b) {
  const C = cv.ctx;
  if (!C) return false;
  const map = hubMapFor(C.model, C.modeW, C.mw, C.mh).slice();
  const toMod = (x) => (x.mod != null ? x.mod : map.indexOf(x.hub)); // -1 — разъём свободен
  const valOf = (x) => (x.mod != null ? map[x.mod] : x.hub);
  const ia = toMod(a),
    ib = toMod(b),
    va = valOf(a),
    vb = valOf(b);
  if (va === vb && ia === ib) return false;
  if (ia >= 0) map[ia] = vb;
  if (ib >= 0) map[ib] = va;
  if (ia < 0 && ib < 0) return false; // два свободных разъёма — менять нечего
  const def = defaultHubMap(C.model, C.modeW, C.mw, C.mh);
  if (map.every((v, i) => v === def[i])) delete wiring.hubMap[C.key];
  else wiring.hubMap[C.key] = map;
  return true;
}
function hubMapChanged() {
  if (!lastResult) return;
  drawWireMap();
  renderCardView();
  renderSummary(lastResult);
  if (v3.view !== "plan") draw3D(lastResult);
}
$("cvReset").addEventListener("click", () => {
  if (cv.ctx) {
    delete wiring.hubMap[cv.ctx.key];
    hubMapChanged();
    toast("Порядок JH возвращён по умолчанию");
  }
});
{
  const svgC = $("cvSvg");
  let drag = null;
  const toSvg = (e) => {
    const pt = svgC.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const m = svgC.getScreenCTM();
    return m ? pt.matrixTransform(m.inverse()) : { x: 0, y: 0 };
  };
  const endOf = (el) => {
    if (!el) return null;
    const t = el.closest("[data-mod],[data-hub],[data-rib]");
    if (!t || !svgC.contains(t)) return null;
    if (t.dataset.mod != null) return { mod: Number(t.dataset.mod), el: t };
    if (t.dataset.hub != null) return { hub: Number(t.dataset.hub), el: t };
    return { hub: Number(t.dataset.rib), el: t };
  };
  const NSu = "http://www.w3.org/2000/svg";
  svgC.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const src = endOf(e.target);
    if (!src) return;
    const p = toSvg(e);
    drag = { src, x0: e.clientX, y0: e.clientY, sx: p.x, sy: p.y, moved: false, line: null, mark: null, tgt: null };
    svgC.setPointerCapture(e.pointerId);
  });
  svgC.addEventListener("pointermove", (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5) return;
    if (!drag.moved) {
      drag.moved = true;
      svgC.classList.add("dragging");
      drag.line = document.createElementNS(NSu, "path");
      drag.line.setAttribute("fill", "none");
      drag.line.setAttribute("stroke", "#16202B");
      drag.line.setAttribute("stroke-width", "3");
      drag.line.setAttribute("stroke-dasharray", "7 5");
      drag.line.style.pointerEvents = "none";
      drag.mark = document.createElementNS(NSu, "rect");
      drag.mark.setAttribute("fill", "none");
      drag.mark.setAttribute("stroke", "#16202B");
      drag.mark.setAttribute("stroke-width", "3");
      drag.mark.setAttribute("rx", "4");
      drag.mark.style.pointerEvents = "none";
      drag.mark.style.display = "none";
      svgC.append(drag.line, drag.mark);
    }
    const p = toSvg(e);
    drag.line.setAttribute("d", `M${drag.sx} ${drag.sy} L${p.x} ${p.y}`);
    const t = endOf(document.elementFromPoint(e.clientX, e.clientY));
    drag.tgt = t && t.el !== drag.src.el ? t : null;
    if (drag.tgt) {
      const d = drag.tgt.el.dataset,
        isMod = drag.tgt.mod != null;
      const x = Number(d.x),
        y = Number(d.y),
        w = isMod ? Number(d.w) : 0,
        h = isMod ? Number(d.h) : 0;
      if (Number.isFinite(x)) {
        drag.mark.style.display = "";
        drag.mark.setAttribute("x", isMod ? x + 1 : x - 48);
        drag.mark.setAttribute("y", isMod ? y + 1 : y - 26);
        drag.mark.setAttribute("width", isMod ? w - 2 : 96);
        drag.mark.setAttribute("height", isMod ? h - 2 : 52);
      }
    } else drag.mark.style.display = "none";
  });
  const finish = (e, cancel) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    svgC.classList.remove("dragging");
    if (d.line) d.line.remove();
    if (d.mark) d.mark.remove();
    if (cancel || !d.moved || !d.tgt) return;
    // шлейф/разъём на разъём — это перенос модуля на другой разъём; модуль на модуль — обмен
    const a = d.src.mod != null ? { mod: d.src.mod } : { hub: d.src.hub };
    const b = d.tgt.mod != null ? { mod: d.tgt.mod } : { hub: d.tgt.hub };
    if (applyHubSwap(a, b)) hubMapChanged();
  };
  svgC.addEventListener("pointerup", (e) => finish(e, false));
  svgC.addEventListener("pointercancel", (e) => finish(e, true));
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && drag) finish(e, true);
  });
  const setHL = (n) => {
    svgC.classList.toggle("hov", !!n);
    svgC.querySelectorAll("[data-n]").forEach((e) => e.classList.toggle("hl", e.dataset.n === n));
  };
  svgC.addEventListener("pointerover", (e) => {
    const t = e.target.closest("[data-n]");
    setHL(t ? t.dataset.n : null);
  });
  svgC.addEventListener("pointerleave", () => setHL(null));
}
cvSel.addEventListener("change", () => {
  wiring.sel = Number(cvSel.value);
  drawWireMap();
  renderCardView();
});
for (const [id, d] of [
  ["cvPrev", -1],
  ["cvNext", 1],
])
  $(id).addEventListener("click", () => {
    const opts = [...cvSel.options].map((o) => Number(o.value)),
      k = opts.indexOf(wiring.sel) + d;
    if (k >= 0 && k < opts.length) {
      wiring.sel = opts[k];
      drawWireMap();
      renderCardView();
    }
  });
document.querySelectorAll("#cvSide button").forEach((b) =>
  b.addEventListener("click", () => {
    wiring.side = b.dataset.v;
    renderCardView();
  }),
);

function refreshAll() {
  if (lastResult) renderResult(lastResult);
}

document.querySelectorAll("#snakeSeg button").forEach((b) =>
  b.addEventListener("click", () => {
    wiring.snake = b.dataset.v;
    wiring.key = null;
    document.querySelectorAll("#snakeSeg button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    refreshAll();
  }),
);
$("autoBtn").addEventListener("click", () => {
  wiring.key = null;
  refreshAll();
});
function setSafe(on) {
  wiring.safe = !!on;
  wiring.key = null;
  document
    .querySelectorAll("#safeSeg button")
    .forEach((x) => x.setAttribute("aria-pressed", String((x.dataset.v === "1") === wiring.safe)));
  refreshAll();
}
document
  .querySelectorAll("#safeSeg button")
  .forEach((b) => b.addEventListener("click", () => setSafe(b.dataset.v === "1")));
document.querySelectorAll("#mapSideSeg button").forEach((b) =>
  b.addEventListener("click", () => {
    wiring.mapSide = b.dataset.v;
    document.querySelectorAll("#mapSideSeg button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    drawWireMap();
  }),
);
function setBits(bits) {
  wiring.bits = bits === 10 ? 10 : 8;
  PIXELS_PER_PORT = LIMIT = wiring.bits === 10 ? PORT_10BIT : PORT_8BIT;
  document
    .querySelectorAll("#bitSeg button")
    .forEach((x) => x.setAttribute("aria-pressed", String(Number(x.dataset.v) === wiring.bits)));
  $("note").textContent =
    `Число портов RJ45 берётся из раскладки карт: порт держит до ${fmt(PIXELS_PER_PORT)} px (${wiring.bits} бит) по правилу прямоугольника. Ёмкость контроллера не больше, чем «портов × предел порта».`;
  wiring.key = null;
}
document.querySelectorAll("#bitSeg button").forEach((b) =>
  b.addEventListener("click", () => {
    setBits(Number(b.dataset.v));
    calculate();
  }),
);
cardModelSel.addEventListener("change", () => {
  wiring.mode = null;
  wiring.key = null;
  refreshAll();
});
document.querySelectorAll("#modeSeg button").forEach((b) =>
  b.addEventListener("click", () => {
    wiring.mode = b.dataset.v;
    wiring.key = null;
    refreshAll();
  }),
);
