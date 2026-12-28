// 3D плоского экрана
// Часть калькулятора LED-экранов. Файлы подключаются по порядку номеров и работают в общей области видимости.

// =====================================================================
//  3D
// =====================================================================
const v3 = { view: "plan", yaw: 0.5, pitch: 0.14, zoom: 1, panX: 0, panY: 0, showMapping: true };
const cv3 = $("v3d");
function setView(view) {
  const prevView = v3.view;
  v3.view = view;
  document
    .querySelectorAll("#viewbar button")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
  stage.classList.toggle("v3d", view !== "plan");
  $("v3hint").hidden = view === "plan";
  $("legend").hidden = view !== "plan";
  const targetPitch = BD && !BD.error && !BD.flat ? (BD.ring ? 0.42 : 0.22) : 0.14;
  const targetYaw = view === "back" ? Math.PI + 0.5 : 0.5;
  if (view === "plan") {
    if (v3.animId) {
      cancelAnimationFrame(v3.animId);
      v3.animId = null;
    }
    if (lastResult) drawScreen(lastResult);
    return;
  }
  if (prevView === "plan" || !lastResult) {
    v3.yaw = targetYaw;
    v3.pitch = targetPitch;
    v3.panX = 0;
    v3.panY = 0;
    if (lastResult) draw3D(lastResult);
    return;
  }
  // Плавный облёт камеры между ракурсами
  const startYaw = v3.yaw,
    startPitch = v3.pitch;
  let dy = (targetYaw - startYaw) % (Math.PI * 2);
  if (dy > Math.PI) dy -= Math.PI * 2;
  if (dy < -Math.PI) dy += Math.PI * 2;
  const t0 = performance.now(),
    dur = 480;
  if (v3.animId) cancelAnimationFrame(v3.animId);
  const step = (now) => {
    const p = Math.min(1, (now - t0) / dur);
    const ease = 1 - Math.pow(1 - p, 3);
    v3.yaw = startYaw + dy * ease;
    v3.pitch = startPitch + (targetPitch - startPitch) * ease;
    if (lastResult) draw3D(lastResult);
    if (p < 1) v3.animId = requestAnimationFrame(step);
    else v3.animId = null;
  };
  v3.animId = requestAnimationFrame(step);
}
document.querySelectorAll("#viewbar button").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));

// Подпись разъёма JH сзади: тёмная плашка с белым текстом — читается на любой заливке порта
function jhBadge(ctx, pt, lab) {
  ctx.save();
  ctx.font = "600 10px IBM Plex Mono, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const w = Math.max(28, ctx.measureText(lab).width + 10);
  ctx.fillStyle = "rgba(14,20,28,.82)";
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(pt[0] - w / 2, pt[1] - 8, w, 16, 4);
  else ctx.rect(pt[0] - w / 2, pt[1] - 8, w, 16);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.fillText(lab, pt[0], pt[1]);
  ctx.restore();
}
// Бегущий сигнал по кабелю: белые штрихи поверх текущего пути, движутся от контроллера к картам
const FLOW_REDUCED = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const flowOn = () => v3.showMapping !== false && !FLOW_REDUCED;
const flowOffset = () => -((performance.now() / 40) % 16);
function flowStroke(ctx, alpha = 0.95) {
  if (!flowOn()) return;
  ctx.save();
  ctx.setLineDash([5, 11]);
  ctx.lineDashOffset = flowOffset();
  ctx.lineCap = "round";
  ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
}
let flowTimer = null,
  flowCost = 0;
function flowLoop() {
  flowTimer = null;
  if (!lastResult || v3.view === "plan" || !flowOn() || document.hidden) return;
  const curved = BD && !BD.error && !BD.flat;
  if (v3.view !== "back" && !curved) return; // у плоского экрана кабели видны только сзади
  if (!(typeof mediaState !== "undefined" && mediaState.rafId)) {
    // видео и так перерисовывает кадры
    const t0 = performance.now();
    draw3DBase(lastResult);
    flowCost = performance.now() - t0;
  }
  flowTimer = setTimeout(() => requestAnimationFrame(flowLoop), flowCost > 30 ? 160 : 45); // тяжёлый экран — реже
}
function flowKick() {
  if (!flowTimer && flowOn()) flowTimer = setTimeout(flowLoop, 45);
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) flowKick();
});
function draw3D(r) {
  draw3DBase(r);
  flowKick();
}
function draw3DBase(r) {
  if (r && BD && !BD.error && !BD.flat) return draw3DCurved(r, BD);
  const w = stage.clientWidth || 700;
  const h = Math.round(Math.min(Math.max(w * 0.62, 300), 470));
  if (Math.abs(stage.clientHeight - h) > 1) stage.style.height = h + "px";
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv3.width = Math.round(w * dpr);
  cv3.height = Math.round(h * dpr);
  const ctx = cv3.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = "#EEF1F4";
  ctx.fillRect(0, 0, w, h);
  if (!r) return;
  const W = r.W,
    H = r.H,
    D = Math.min(120, Math.max(50, Math.min(W, H) * 0.04));
  if (typeof mediaState !== "undefined" && mediaState.mode !== "off") updateMediaCanvas(r);
  const lift = 0; // низ экрана на полу
  const px2mm = r.m.size[0] / r.m.res[0],
    py2mm = r.m.size[1] / r.m.res[1];
  const personX = W / 2 + Math.max(500, W * 0.05) + 300;
  const ctrl = { x: 0, z: -D - Math.max(900, H * 0.25) };
  const cx = (-W / 2 + personX + 300) / 2,
    cy = Math.max(H, 1750) / 2,
    cz = -D / 2;
  const span = Math.max(W + 2000, H * 1.4, 3000);
  const cyw = Math.cos(v3.yaw),
    syw = Math.sin(v3.yaw),
    cp = Math.cos(v3.pitch),
    sp = Math.sin(v3.pitch);
  const dist = span * 1.9;
  const tr = (x, y, z) => {
    x -= cx;
    y -= cy;
    z -= cz;
    const x1 = x * cyw + z * syw,
      z1 = -x * syw + z * cyw;
    return [x1, y * cp - z1 * sp, y * sp + z1 * cp];
  };
  const pr = (p) => {
    const d = dist - p[2];
    return [p[0] / d, -p[1] / d, d];
  };
  const P = (x, y, z) => pr(tr(x, y + lift, z));
  // вписываем в кадр
  const key = [
    [-W / 2, 0, 0],
    [W / 2, 0, 0],
    [-W / 2, H, 0],
    [W / 2, H, 0],
    [-W / 2, 0, -D],
    [W / 2, H, -D],
    [personX, 2050, 0],
    [personX, 0, 0],
    [-W / 2 - 600, 0, 900],
    [personX + 400, 0, -1200],
    [ctrl.x, 0, ctrl.z],
  ];
  let bx0 = Infinity,
    by0 = Infinity,
    bx1 = -Infinity,
    by1 = -Infinity;
  key.forEach(([x, y, z]) => {
    const p = P(x, y, z);
    bx0 = Math.min(bx0, p[0]);
    by0 = Math.min(by0, p[1]);
    bx1 = Math.max(bx1, p[0]);
    by1 = Math.max(by1, p[1]);
  });
  const s = Math.min((w - 40) / (bx1 - bx0), (h - 40) / (by1 - by0)) * (v3.zoom || 1);
  const ox = w / 2 - ((bx0 + bx1) / 2) * s + (v3.panX || 0),
    oy = h / 2 - ((by0 + by1) / 2) * s + (v3.panY || 0);
  const S = (x, y, z) => {
    const p = P(x, y, z);
    return [ox + p[0] * s, oy + p[1] * s];
  };
  const poly = (pts, fill, stroke, lw) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw || 1;
      ctx.stroke();
    }
  };
  const line = (a, b, col, lw) => {
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.strokeStyle = col;
    ctx.lineWidth = lw || 1;
    ctx.stroke();
  };

  // пол с сеткой по 1 м
  const fx0 = Math.floor((-W / 2 - 1500) / 1000) * 1000,
    fx1 = Math.ceil((personX + 1200) / 1000) * 1000,
    fz0 = Math.floor((ctrl.z - 800) / 1000) * 1000,
    fz1 = 2000;
  poly([S(fx0, 0, fz0), S(fx1, 0, fz0), S(fx1, 0, fz1), S(fx0, 0, fz1)], "#E2E7EC");
  ctx.globalAlpha = 0.55;
  for (let x = fx0; x <= fx1; x += 1000) line(S(x, 0, fz0), S(x, 0, fz1), "#C9D1DA");
  for (let z = fz0; z <= fz1; z += 1000) line(S(fx0, 0, z), S(fx1, 0, z), "#C9D1DA");
  ctx.globalAlpha = 1;

  // какая сторона к нам
  const n = tr(0, 0, 1),
    o = tr(0, 0, 0);
  const nz = [n[0] - o[0], n[1] - o[1], n[2] - o[2]];
  const cen = tr(0, H / 2, 0);
  const frontVisible = nz[0] * -cen[0] + nz[1] * -cen[1] + nz[2] * (dist - cen[2]) > 0;

  const g = wiring.grid,
    ports = wiring.ports || [];
  const overSet = new Set(ports.filter((p) => p.over).map((p) => p.port));
  const cardMM = (c) => ({
    x0: -W / 2 + c.x * px2mm,
    x1: -W / 2 + (c.x + c.w) * px2mm,
    yTop: H - c.y * py2mm,
    yBot: H - (c.y + c.h) * py2mm,
  });
  const lighten = (hex, k) => {
    const n = parseInt(hex.slice(1), 16),
      f = (v) => Math.round(v + (255 - v) * k);
    return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
  };

  // Контуры кабинетов (без кабинета — зон приёмных карт) цветом порта, на плоскости z.
  // Соседние кабинеты разных портов: каждый контур чуть внутри, чтобы были видны оба цвета.
  // Если кабинеты на экране мельче 7 px — обводим порт целиком. Возвращает "cards", "ports" или null.
  function cardOutlines(z, front) {
    if (!g || !wiring.assign || !ports.length) return null;
    const a = S(-W / 2, 0, z),
      b = S(W / 2, 0, z),
      c = S(-W / 2, H, z);
    const kx = Math.hypot(b[0] - a[0], b[1] - a[1]) / W,
      ky = Math.hypot(c[0] - a[0], c[1] - a[1]) / H; // px экрана на мм
    const minW = Math.min(...g.colW) * px2mm * kx,
      minH = Math.min(...g.rowH) * py2mm * ky;
    const colOf = (p) =>
      overSet.has(p) ? (front ? "#FF5A4F" : "#B42318") : front ? lighten(portColor(p || 1), 0.3) : portColor(p || 1);
    const dashOf = (p) => ctx.setLineDash(overSet.has(p) ? [6, 4] : []);
    const rectQ = (x0, x1, yb, yt) => [S(x0, yb, z), S(x1, yb, z), S(x1, yt, z), S(x0, yt, z)];
    ctx.save();
    ctx.lineJoin = "round";
    let mode;
    if (minW < 7 || minH < 7) {
      for (const P of ports) {
        const col = colOf(P.port);
        if (front) {
          ctx.shadowColor = col;
          ctx.shadowBlur = 8;
        }
        dashOf(P.port);
        const x0 = -W / 2 + P.x0 * px2mm,
          x1 = -W / 2 + P.x1 * px2mm,
          yt = H - P.y0 * py2mm,
          yb = H - P.y1 * py2mm;
        const ix = Math.min(2 / kx, (x1 - x0) * 0.1),
          iy = Math.min(2 / ky, (yt - yb) * 0.1);
        poly(rectQ(x0 + ix, x1 - ix, yb + iy, yt - iy), null, col, 2);
      }
      mode = "ports";
    } else {
      const small = Math.min(minW, minH) < 22;
      g.cards.forEach((cd, i) => {
        const p = wiring.assign[i],
          m = cardMM(cd),
          col = colOf(p);
        if (front) {
          ctx.shadowColor = col;
          ctx.shadowBlur = small ? 4 : 7;
        }
        dashOf(p);
        const ix = Math.min(2 / kx, (m.x1 - m.x0) * 0.12),
          iy = Math.min(2 / ky, (m.yTop - m.yBot) * 0.12);
        poly(rectQ(m.x0 + ix, m.x1 - ix, m.yBot + iy, m.yTop - iy), null, col, small ? 1.2 : 2);
      });
      // мелкие кабинеты: границы портов — толще, чтобы порты не сливались
      if (small) {
        ctx.shadowBlur = 0;
        ctx.setLineDash([]);
        for (const P of ports) {
          const x0 = -W / 2 + P.x0 * px2mm,
            x1 = -W / 2 + P.x1 * px2mm,
            yt = H - P.y0 * py2mm,
            yb = H - P.y1 * py2mm;
          poly(rectQ(x0, x1, yb, yt), null, front ? "rgba(255,255,255,.85)" : "rgba(22,32,43,.85)", 1.6);
        }
      }
      mode = "cards";
    }
    ctx.restore();
    // номера портов спереди — в центре зоны порта
    if (front && ports.length <= 24) {
      ctx.font = "600 11px IBM Plex Sans, Segoe UI, sans-serif";
      ctx.textAlign = "center";
      for (const P of ports) {
        // ровный прямоугольник — метка в центре; неровный (ручная правка) — на карте порта ближе к его середине
        let x0 = -W / 2 + P.x0 * px2mm,
          x1 = -W / 2 + P.x1 * px2mm,
          yt = H - P.y0 * py2mm,
          yb = H - P.y1 * py2mm;
        if (P.sum !== P.area) {
          const cxp = P.idx.reduce((a, i) => a + g.cards[i].x + g.cards[i].w / 2, 0) / P.idx.length;
          const cyp = P.idx.reduce((a, i) => a + g.cards[i].y + g.cards[i].h / 2, 0) / P.idx.length;
          const near = P.idx.reduce((bi, i) => {
            const c = g.cards[i],
              d = (c.x + c.w / 2 - cxp) ** 2 + (c.y + c.h / 2 - cyp) ** 2;
            return !bi || d < bi.d ? { i, d } : bi;
          }, null);
          const m = cardMM(g.cards[near.i]);
          x0 = m.x0;
          x1 = m.x1;
          yt = m.yTop;
          yb = m.yBot;
        }
        if ((x1 - x0) * kx < 34 || (yt - yb) * ky < 20) continue;
        const t = S((x0 + x1) / 2, (yt + yb) / 2, z),
          label = "П" + P.port,
          tw = ctx.measureText(label).width + 10;
        ctx.fillStyle = overSet.has(P.port) ? "#B42318" : portColor(P.port);
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(t[0] - tw / 2, t[1] - 8, tw, 16, 8) : ctx.rect(t[0] - tw / 2, t[1] - 8, tw, 16);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.fillText(label, t[0], t[1] + 4);
      }
    }
    return mode;
  }

  function drawBox(x0, x1, y0, y1, z0, z1, col) {
    const V = (x, y, z) => ({ s: S(x, y, z), d: tr(x, y + lift, z)[2] });
    const faces = [
      [
        [x0, y1, z0],
        [x1, y1, z0],
        [x1, y1, z1],
        [x0, y1, z1],
      ],
      [
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y1, z1],
        [x0, y1, z1],
      ],
      [
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y1, z0],
        [x0, y1, z0],
      ],
      [
        [x0, y0, z0],
        [x0, y0, z1],
        [x0, y1, z1],
        [x0, y1, z0],
      ],
      [
        [x1, y0, z0],
        [x1, y0, z1],
        [x1, y1, z1],
        [x1, y1, z0],
      ],
    ].map((f, k) => {
      const v = f.map(([x, y, z]) => V(x, y, z));
      return { pts: v.map((q) => q.s), d: v.reduce((a, q) => a + q.d, 0) / 4, k };
    });
    faces.sort((a, b) => a.d - b.d);
    const shade = ["#4B5868", "#2E3946", "#2E3946", "#25303B", "#25303B"];
    faces.forEach((f) => poly(f.pts, col || shade[f.k], "rgba(0,0,0,.25)", 1));
  }
  function drawController() {
    const z0 = ctrl.z;
    drawBox(ctrl.x - 240, ctrl.x + 240, 0, 90, z0 - 160, z0 + 160);
    const t = S(ctrl.x, 260, z0);
    ctx.fillStyle = "#16202B";
    ctx.font = "600 11px IBM Plex Sans, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("контроллер", t[0], t[1]);
  }
  function drawSlabSides(zFace) {
    // боковые грани «толщины» экрана
    const zb = -D;
    poly([S(-W / 2, H, 0), S(W / 2, H, 0), S(W / 2, H, zb), S(-W / 2, H, zb)], "#4B5663");
    poly([S(W / 2, 0, 0), S(W / 2, H, 0), S(W / 2, H, zb), S(W / 2, 0, zb)], "#3A4450");
    poly([S(-W / 2, 0, 0), S(-W / 2, H, 0), S(-W / 2, H, zb), S(-W / 2, 0, zb)], "#3A4450");
    void zFace;
  }
  function gridLines(z, colMM, rowMM, col, lw, minPx) {
    const a = S(-W / 2, 0, z),
      b = S(W / 2, 0, z),
      c = S(-W / 2, H, z);
    const stepX = colMM.length > 1 ? (Math.hypot(b[0] - a[0], b[1] - a[1]) * (colMM[1] - colMM[0])) / W : 99;
    const stepY = rowMM.length > 1 ? (Math.hypot(c[0] - a[0], c[1] - a[1]) * (rowMM[1] - rowMM[0])) / H : 99;
    if (stepX >= minPx) colMM.forEach((x) => line(S(x, 0, z), S(x, H, z), col, lw));
    if (stepY >= minPx) rowMM.forEach((y) => line(S(-W / 2, y, z), S(W / 2, y, z), col, lw));
    return stepX >= minPx && stepY >= minPx;
  }
  const modCols = [],
    modRows = [];
  for (let i = 1; i < r.mx; i++) modCols.push(-W / 2 + i * r.m.size[0]);
  for (let j = 1; j < r.my; j++) modRows.push(j * r.m.size[1]);
  const cabCols = [],
    cabRows = [];
  if (r.cab) {
    for (let i = 1; i < r.cx; i++) cabCols.push(-W / 2 + i * r.cab[0]);
    for (let j = 1; j < r.cy; j++) cabRows.push(j * r.cab[1]);
  }

  if (frontVisible) {
    drawController();
    drawSlabSides(0);
    const q = [S(-W / 2, 0, 0), S(W / 2, 0, 0), S(W / 2, H, 0), S(-W / 2, H, 0)];
    const gr = ctx.createLinearGradient(q[3][0], q[3][1], q[1][0], q[1][1]);
    gr.addColorStop(0, "#1E2A38");
    gr.addColorStop(1, "#0E1419");
    poly(q, gr);
    if (typeof mediaState !== "undefined" && mediaState.mode !== "off") {
      updateMediaCanvas(r);
      drawQuadMedia(ctx, q[3], q[2], q[1], q[0], 0, 1, 1);
    }
    let modShown = true,
      ol = null;
    if (v3.showMapping !== false) {
      modShown = gridLines(0, modCols, modRows, "rgba(150,180,210,0.28)", 1, 4);
      if (r.cab) gridLines(0, cabCols, cabRows, "rgba(205,222,240,0.55)", 1, 3);
      ol = cardOutlines(0, true);
    }
    poly(q, null, "#3A4756", 1.2);
    const what = r.cab ? "кабинетов" : "зон приёмных карт";
    $("v3hint").textContent =
      "ЛКМ — вращение, ПКМ — перемещение, колесо/щипок — масштаб. " +
      (v3.showMapping === false
        ? "Чистый вид экрана (сетка и порты скрыты)"
        : "Спереди: " +
          (ol === "cards"
            ? `контуры ${what} цветом порта`
            : ol === "ports"
              ? `${r.cab ? "кабинеты" : "карты"} мелкие — обведены порты целиком`
              : r.cab
                ? "яркие линии — кабинеты"
                : "линии — модули") +
          (overSet.size ? ", красный — перегруженный порт" : "") +
          (modShown ? "" : " (сетка модулей скрыта — слишком мелкая)")) +
      ". Человек — 1,75 м.";
  } else {
    drawSlabSides(-D);
    const q = [S(-W / 2, 0, -D), S(W / 2, 0, -D), S(W / 2, H, -D), S(-W / 2, H, -D)];
    poly(q, "#8E99A6");
    if (r.cab) gridLines(-D, cabCols, cabRows, "rgba(60,72,86,0.75)", 1.2, 3);
    else gridLines(-D, modCols, modRows, "rgba(60,72,86,0.35)", 1, 5);
    poly(q, null, "#3A4756", 1.2);
    cardOutlines(-D, false);
    if (g) {
      // карты
      const zc = -D - 18;
      const isCab = !!r.cab;
      const modW_px = r.m.res[0],
        modH_px = r.m.res[1];
      const cardModel = wiring.grid.model;
      const modeId = wiring.modeUsed;
      const jLabels = [];

      g.cards.forEach((c, i) => {
        const m = cardMM(c),
          p = wiring.assign[i];
        const mw = Math.round(c.w / modW_px);
        const mh = Math.round(c.h / modH_px);
        const col = overSet.has(p) ? "#B42318" : portColor(p);

        // Рисуем контур карты на задней панели
        const x0 = -W / 2 + c.x * px2mm,
          x1 = -W / 2 + (c.x + c.w) * px2mm,
          yt = H - c.y * py2mm,
          yb = H - (c.y + c.h) * py2mm;
        poly(
          [S(x0, yb, zc), S(x1, yb, zc), S(x1, yt, zc), S(x0, yt, zc)],
          portColor(p),
          overSet.has(p) ? "#B42318" : "rgba(10,16,24,.7)",
          overSet.has(p) ? 2.4 : 1.6,
        );
        // границы модулей внутри карты — видно, где какой модуль
        if (v3.showMapping !== false && mw > 0 && mh > 0) {
          const segs = [];
          for (let k = 1; k < mw; k++) {
            const xx = x0 + k * modW_px * px2mm;
            segs.push([S(xx, yb, zc), S(xx, yt, zc)]);
          }
          for (let k = 1; k < mh; k++) {
            const yy = yt - k * modH_px * py2mm;
            segs.push([S(x0, yy, zc), S(x1, yy, zc)]);
          }
          ctx.strokeStyle = "rgba(10,16,24,.28)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          segs.forEach(([a, b]) => {
            ctx.moveTo(a[0], a[1]);
            ctx.lineTo(b[0], b[1]);
          });
          ctx.stroke();
        }

        // подписи разъёмов JH собираем и рисуем после кабелей — кабель не закрывает подпись
        if (v3.showMapping !== false && mw > 0 && mh > 0) {
          for (let sy = 0; sy < mh; sy++)
            for (let sx = 0; sx < mw; sx++) {
              const jLab = getExactHubLabel(cardModel, modeId, mw, mh, sx, sy);
              if (!jLab) continue;
              const subX0 = x0 + sx * modW_px * px2mm,
                subX1 = x0 + (sx + 1) * modW_px * px2mm;
              const subY0 = yt - sy * modH_px * py2mm,
                subY1 = yt - (sy + 1) * modH_px * py2mm;
              const pSz1 = S(subX0, subY0, zc),
                pSz2 = S(subX1, subY1, zc);
              if (Math.hypot(pSz2[0] - pSz1[0], pSz2[1] - pSz1[1]) >= 20)
                jLabels.push([S((subX0 + subX1) / 2, (subY0 + subY1) / 2, zc), jLab]);
            }
        }
      });
      // кабели — в той же плоскости, что и карты: при повороте линия не «уезжает» от карты
      const zk = zc - 2;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      const path = (pts) => {
        ctx.beginPath();
        pts.forEach((pt, k) => (k ? ctx.lineTo(pt[0], pt[1]) : ctx.moveTo(pt[0], pt[1])));
      };
      const centerOf = (i) => {
        const m = cardMM(g.cards[i]);
        return [(m.x0 + m.x1) / 2, (m.yTop + m.yBot) / 2, m];
      };
      // 1) от контроллера к первой карте порта: по полу и вверх по спине экрана, тонко и под змейками
      for (const p of ports) {
        if (!p.chain.length) continue;
        const col = p.over ? "#B42318" : portColor(p.port),
          [fx, fy, fm] = centerOf(p.chain[0]);
        const pts = [
          S(ctrl.x + ((p.port % 6) - 3) * 40, 90, ctrl.z + 160),
          S(fx, 0, -D - 60),
          S(fx, 0, zk),
          S(fx, fm.yBot, zk),
          S(fx, fy, zk),
        ];
        path(pts);
        ctx.strokeStyle = "rgba(10,16,24,.55)";
        ctx.lineWidth = 3.4;
        ctx.stroke();
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        flowStroke(ctx, 0.8);
      }
      // 2) змейка по картам: тёмная линия со стрелками (на заливке порта цветная линия не видна) + бегущий сигнал
      const arrow = (a, b2, col) => {
        const dx = b2[0] - a[0],
          dy = b2[1] - a[1],
          L = Math.hypot(dx, dy);
        if (L < 26) return;
        const ux = dx / L,
          uy = dy / L,
          tx = a[0] + dx * 0.62,
          ty = a[1] + dy * 0.62,
          sz = 6;
        ctx.beginPath();
        ctx.moveTo(tx + ux * sz, ty + uy * sz);
        ctx.lineTo(tx - ux * sz - uy * sz * 0.8, ty - uy * sz + ux * sz * 0.8);
        ctx.lineTo(tx - ux * sz + uy * sz * 0.8, ty - uy * sz - ux * sz * 0.8);
        ctx.closePath();
        ctx.fillStyle = col;
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,.9)";
        ctx.lineWidth = 1;
        ctx.stroke();
      };
      const marks = [];
      for (const p of ports) {
        if (!p.chain.length) continue;
        const col = p.over ? "#B42318" : portColor(p.port);
        const pts = p.chain.map((i) => {
          const [x, y] = centerOf(i);
          return S(x, y, zk);
        });
        if (pts.length > 1) {
          path(pts);
          ctx.strokeStyle = "rgba(10,16,24,.9)";
          ctx.lineWidth = p.over ? 4.5 : 3.6;
          ctx.setLineDash(p.over ? [7, 4] : []);
          ctx.stroke();
          ctx.setLineDash([]);
          flowStroke(ctx);
          for (let k = 1; k < pts.length; k++) arrow(pts[k - 1], pts[k], "#0E141A");
        }
        marks.push({ p, col, a: pts[0], z: pts[pts.length - 1], one: pts.length === 1 });
      }
      // 3) подписи JH поверх кабелей
      for (const [pt, lab] of jLabels) jhBadge(ctx, pt, lab);
      // 4) начало и конец змейки (S/E, как на схеме) и номер порта
      const dot = (pt, txt, fill, stroke, color) => {
        ctx.beginPath();
        ctx.arc(pt[0], pt[1], 7.5, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = stroke;
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.font = "700 9px IBM Plex Sans, Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(txt, pt[0], pt[1] + 0.5);
        ctx.textBaseline = "alphabetic";
      };
      for (const mk of marks) {
        dot(mk.a, "S", "#fff", mk.col, mk.col);
        if (!mk.one) dot(mk.z, "E", mk.col, "#fff", "#fff");
        if (ports.length <= 24) {
          const t = mk.a;
          ctx.font = "600 11px IBM Plex Sans, Segoe UI, sans-serif";
          const label = "П" + mk.p.port,
            tw = ctx.measureText(label).width + 10;
          ctx.fillStyle = mk.col;
          ctx.beginPath();
          ctx.roundRect
            ? ctx.roundRect(t[0] - tw / 2, t[1] - 27, tw, 16, 8)
            : ctx.rect(t[0] - tw / 2, t[1] - 27, tw, 16);
          ctx.fill();
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = "#fff";
          ctx.textAlign = "center";
          ctx.fillText(label, t[0], t[1] - 15);
        }
      }
      ctx.lineCap = "butt";
    }
    drawController();
    $("v3hint").textContent =
      `Сзади: приёмные карты, кабели и контуры ${r.cab ? "кабинетов" : "зон карт"} по портам` +
      (overSet.size ? ", перегруженный порт — красный пунктир" : "") +
      ". ЛКМ — вращение, ПКМ — перемещение, колесо/щипок — масштаб. Человек — 1,75 м.";
  }

  // человек для масштаба — плоский силуэт, повёрнутый к нам
  const foot = S(personX, 0, 0),
    head = S(personX, 1750, 0);
  const ph = Math.hypot(head[0] - foot[0], head[1] - foot[1]);
  if (ph > 8) {
    const U = (x, y) => [foot[0] + x * ph, foot[1] - y * ph];
    ctx.fillStyle = "rgba(22,32,43,0.72)";
    const body = [
      [-0.115, 0.8],
      [0.115, 0.8],
      [0.15, 0.5],
      [0.12, 0.49],
      [0.1, 0.62],
      [0.085, 0.47],
      [0.075, 0.0],
      [0.015, 0.0],
      [0.0, 0.42],
      [-0.015, 0.0],
      [-0.075, 0.0],
      [-0.085, 0.47],
      [-0.1, 0.62],
      [-0.12, 0.49],
      [-0.15, 0.5],
    ];
    poly(
      body.map(([x, y]) => U(x, y)),
      "rgba(22,32,43,0.72)",
    );
    ctx.fillStyle = "rgba(22,32,43,0.72)";
    ctx.beginPath();
    const hc = U(0, 0.895);
    ctx.arc(hc[0], hc[1], 0.068 * ph, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#16202B";
    ctx.font = "500 11px IBM Plex Sans, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("1,75 м", head[0], head[1] - 0.06 * ph - 4);
  }
  // подпись размеров
  ctx.fillStyle = "#5B6776";
  ctx.font = "500 12px IBM Plex Sans, Segoe UI, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(`${fmt(r.W)} × ${fmt(r.H)} мм`, 12, h - 12);
}
function setZoom3D(z) {
  v3.zoom = Math.min(3.5, Math.max(0.45, z));
  const zv = $("zoomVal");
  if (zv) zv.textContent = Math.round(v3.zoom * 100) + "%";
  if (lastResult && v3.view !== "plan") draw3D(lastResult);
}

(function () {
  const pts = new Map();
  let drag = null;
  let pinchDist0 = 0,
    pinchZoom0 = 1;

  cv3.addEventListener("contextmenu", (e) => e.preventDefault());
  cv3.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0 && e.button !== 2) return;
    const mode = e.pointerType === "mouse" && e.button === 2 ? "pan" : "rotate";
    if (mode === "pan") e.preventDefault();
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    cv3.classList.add("drag");
    try {
      cv3.setPointerCapture(e.pointerId);
    } catch (_) {}
    if (pts.size === 1) {
      drag = {
        x: e.clientX,
        y: e.clientY,
        yaw: v3.yaw,
        pitch: v3.pitch,
        panX: v3.panX || 0,
        panY: v3.panY || 0,
        mode,
      };
    } else if (pts.size === 2) {
      drag = null;
      const [a, b] = [...pts.values()];
      pinchDist0 = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      pinchZoom0 = v3.zoom || 1;
    }
  });

  cv3.addEventListener("pointermove", (e) => {
    if (!pts.has(e.pointerId) || !lastResult) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      if (pinchDist0 > 10) setZoom3D(pinchZoom0 * (dist / pinchDist0));
      return;
    }
    if (pts.size === 1 && drag) {
      if (drag.mode === "pan") {
        v3.panX = drag.panX + e.clientX - drag.x;
        v3.panY = drag.panY + e.clientY - drag.y;
      } else {
        v3.yaw = drag.yaw + (e.clientX - drag.x) * 0.008;
        v3.pitch = Math.min(1.15, Math.max(-0.15, drag.pitch + (e.clientY - drag.y) * 0.005));
      }
      draw3D(lastResult);
    }
  });

  const end = (e) => {
    pts.delete(e.pointerId);
    if (pts.size === 1) {
      const [rem] = [...pts.values()];
      drag = {
        x: rem.x,
        y: rem.y,
        yaw: v3.yaw,
        pitch: v3.pitch,
        panX: v3.panX || 0,
        panY: v3.panY || 0,
        mode: "rotate",
      };
    } else if (pts.size === 0) {
      drag = null;
      cv3.classList.remove("drag");
    }
  };
  cv3.addEventListener("pointerup", end);
  cv3.addEventListener("pointercancel", end);

  // Масштабирование колёсиком мыши и тачпадом
  cv3.addEventListener(
    "wheel",
    (e) => {
      if (!lastResult || v3.view === "plan") return;
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.0014);
      setZoom3D((v3.zoom || 1) * factor);
    },
    { passive: false },
  );
})();

new ResizeObserver(() => {
  if (wiring.grid) drawWireMap();
}).observe($("mapBox"));
