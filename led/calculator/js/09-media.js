// Контент на экране: шоурил, тест-таблица, свой файл
// Часть калькулятора LED-экранов. Файлы подключаются по порядку номеров и работают в общей области видимости.

// =====================================================================
//  Интерактивный контент на экране (Шоурил, Космос, Тест-таблица, Свой файл),
//  кнопки +/- для шага, быстрые пресеты и сохранение ссылки
// =====================================================================
const mediaState = {
  mode: "neon", // "off" | "neon" | "space" | "test" | "custom"
  cv: document.createElement("canvas"),
  customImg: null,
  customVid: null,
  fit: "contain", // contain | cover | stretch | pixel
  anchor: "center", // для 1:1: center | tl
  rafId: null,
  stars: Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random() * 0.9 + 0.1 })),
};
mediaState.cv.width = 480;
mediaState.cv.height = 270;

function updateMediaCanvas(r) {
  const cv = mediaState.cv;
  const aspect = clamp(r.W / r.H, 0.25, 4.5);
  const cw = Math.round(clamp(320 * Math.sqrt(aspect), 200, 640));
  const ch = Math.round(clamp(cw / aspect, 120, 480));
  if (cv.width !== cw || cv.height !== ch) {
    cv.width = cw;
    cv.height = ch;
  }
  const ctx = cv.getContext("2d");
  const t = performance.now() * 0.001;

  if (mediaState.mode === "custom") {
    ctx.fillStyle = "#0B1016";
    ctx.fillRect(0, 0, cw, ch);
    const src = mediaState.customVid || mediaState.customImg;
    if (src) {
      const sw = src.videoWidth || src.naturalWidth || 0;
      const sh = src.videoHeight || src.naturalHeight || 0;
      if (sw && sh) {
        // Раскладываем кадр в пикселях экрана (RX×RY), потом переводим в холст:
        // так пропорции честные, даже если холст превью другой формы.
        const p = fitPlacement(sw, sh, r.RX, r.RY);
        const kx = cw / r.RX,
          ky = ch / r.RY;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, cw, ch);
        ctx.clip();
        ctx.imageSmoothingEnabled = mediaState.fit !== "pixel" || p.sx < 1;
        ctx.drawImage(src, p.x * kx, p.y * ky, p.w * kx, p.h * ky);
        ctx.restore();
      }
    }
  } else if (mediaState.mode === "neon") {
    // Живой шоурил: глубокий фон + неоновые волны + эквалайзер + плашка разрешения
    const bg = ctx.createLinearGradient(0, 0, cw, ch);
    bg.addColorStop(0, "#090D1A");
    bg.addColorStop(0.5, "#111B36");
    bg.addColorStop(1, "#0B253A");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cw, ch);

    // Сетка перспективы внизу
    ctx.strokeStyle = "rgba(56, 189, 248, 0.14)";
    ctx.lineWidth = 1;
    for (let i = 1; i < 6; i++) {
      const y = ch * 0.55 + (i / 6) * ch * 0.45;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(cw, y);
      ctx.stroke();
    }

    // Неоновые волны
    const waves = [
      { col: "rgba(56, 189, 248, 0.78)", amp: 0.16, freq: 2.2, spd: 1.8, ph: 0 },
      { col: "rgba(168, 85, 247, 0.72)", amp: 0.13, freq: 3.1, spd: -1.4, ph: 1.5 },
      { col: "rgba(236, 72, 153, 0.65)", amp: 0.1, freq: 4.0, spd: 2.3, ph: 3.1 },
    ];
    for (const wv of waves) {
      ctx.beginPath();
      for (let x = 0; x <= cw; x += 6) {
        const u = x / cw;
        const y =
          ch * 0.52 +
          Math.sin(u * Math.PI * 2 * wv.freq + t * wv.spd + wv.ph) * (ch * wv.amp) +
          Math.cos(u * Math.PI * 1.3 - t * 0.9) * (ch * 0.05);
        x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.strokeStyle = wv.col;
      ctx.lineWidth = 2.8;
      ctx.stroke();
    }

    // Динамический спектр-эквалайзер по низу
    const bars = 28,
      bw = cw / bars;
    for (let i = 0; i < bars; i++) {
      const n = 0.25 + 0.75 * Math.pow(Math.sin(i * 0.45 + t * 3.2) * 0.5 + 0.5, 1.6);
      const bh = n * ch * 0.22;
      ctx.fillStyle = `hsla(${195 + (i / bars) * 110}, 90%, 62%, 0.42)`;
      ctx.fillRect(i * bw + 2, ch - bh, Math.max(2, bw - 4), bh);
    }

    // Инфо-титр по центру
    const fs = Math.max(11, Math.min(cw * 0.065, ch * 0.16));
    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    ctx.font = `600 ${fs.toFixed(0)}px "IBM Plex Mono", monospace`;
    ctx.textAlign = "center";
    ctx.fillText(`${r.RX}×${r.RY} px`, cw / 2, ch * 0.43);
    ctx.fillStyle = "rgba(148, 163, 184, 0.88)";
    ctx.font = `500 ${Math.max(9, fs * 0.56).toFixed(0)}px "IBM Plex Sans", sans-serif`;
    ctx.fillText(
      `${(r.W / 1000).toFixed(2).replace(".", ",")} × ${(r.H / 1000).toFixed(2).replace(".", ",")} м · ${r.modName}`,
      cw / 2,
      ch * 0.43 + fs * 0.95,
    );
  } else if (mediaState.mode === "space") {
    // Космический полёт сквозь звёзды и туманность
    const bg = ctx.createRadialGradient(cw * 0.5, ch * 0.5, 4, cw * 0.5, ch * 0.5, Math.max(cw, ch) * 0.75);
    bg.addColorStop(0, "#1D1848");
    bg.addColorStop(0.55, "#0B1126");
    bg.addColorStop(1, "#050711");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cw, ch);

    for (const st of mediaState.stars) {
      const z = (st.z - ((t * 0.22) % 1) + 1) % 1 || 0.01;
      const sx = cw / 2 + ((st.x - 0.5) / z) * cw * 0.55;
      const sy = ch / 2 + ((st.y - 0.5) / z) * ch * 0.55;
      if (sx < 0 || sx > cw || sy < 0 || sy > ch) continue;
      const rad = clamp((1 - z) * 2.8, 0.6, 3.2);
      ctx.fillStyle = `rgba(224, 242, 254, ${(1 - z * 0.85).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    // Орбитальное кольцо
    ctx.save();
    ctx.translate(cw / 2, ch / 2);
    ctx.rotate(t * 0.35);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.min(cw, ch) * 0.28, Math.min(cw, ch) * 0.1, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (mediaState.mode === "test") {
    // Профессиональная инженерная тест-таблица (NovaStar / Pixel Map)
    ctx.fillStyle = "#111822";
    ctx.fillRect(0, 0, cw, ch);

    // Сетка модулей/кабинетов
    const cols = r.cab ? r.cx : r.mx;
    const rows = r.cab ? r.cy : r.my;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const x0 = (i / cols) * cw,
          y0 = (j / rows) * ch;
        const w0 = cw / cols,
          h0 = ch / rows;
        ctx.fillStyle = (i + j) % 2 === 0 ? "#182230" : "#111924";
        ctx.fillRect(x0, y0, w0, h0);
      }
    }

    // Цветные SMPTE-полосы сверху
    const bars = ["#EF4444", "#F59E0B", "#EAB308", "#22C55E", "#06B6D4", "#3B82F6", "#A855F7"];
    bars.forEach((c, idx) => {
      ctx.fillStyle = c;
      ctx.fillRect((idx / bars.length) * cw, 0, cw / bars.length + 1, ch * 0.12);
    });

    // Диагонали, прицел и идеальный круг для проверки геометрии пикселя
    ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(cw, ch);
    ctx.moveTo(cw, 0);
    ctx.lineTo(0, ch);
    ctx.moveTo(cw / 2, 0);
    ctx.lineTo(cw / 2, ch);
    ctx.moveTo(0, ch / 2);
    ctx.lineTo(cw, ch / 2);
    ctx.stroke();

    const rad = Math.min(cw, ch) * 0.36;
    ctx.strokeStyle = "#38BDF8";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cw / 2, ch / 2, rad, 0, Math.PI * 2);
    ctx.stroke();

    // Сканирующая вертикальная линия
    const scanX = ((t * 0.28) % 1) * cw;
    ctx.strokeStyle = "rgba(34, 197, 94, 0.85)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(scanX, 0);
    ctx.lineTo(scanX, ch);
    ctx.stroke();

    // Титр разрешения в центре
    const fs = Math.max(10, Math.min(cw * 0.06, ch * 0.14));
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    const tw = fs * 7.2,
      th = fs * 1.7;
    ctx.fillRect(cw / 2 - tw / 2, ch / 2 - th / 2, tw, th);
    ctx.strokeStyle = "#38BDF8";
    ctx.strokeRect(cw / 2 - tw / 2, ch / 2 - th / 2, tw, th);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `600 ${fs.toFixed(0)}px "IBM Plex Mono", monospace`;
    ctx.textAlign = "center";
    ctx.fillText(`${r.RX}×${r.RY}`, cw / 2, ch / 2 + fs * 0.35);
  }
}

// Наложение среза текстуры [u0..u1] на 4-угольник (tl, tr, br, bl) в 2D Canvas через аффинные полосы
function drawQuadMedia(ctx, tl, tr, br, bl, u0, u1, shade = 1, stepsOverride = null) {
  const cv = mediaState.cv;
  const sw = cv.width,
    sh = cv.height;
  if (!sw || !sh) return;
  const steps = stepsOverride || clamp(Math.ceil(Math.hypot(tr[0] - tl[0], tr[1] - tl[1]) / 18), 1, 20);
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps,
      t1 = (i + 1) / steps;
    const pTL = [tl[0] + (tr[0] - tl[0]) * t0, tl[1] + (tr[1] - tl[1]) * t0];
    const pTR = [tl[0] + (tr[0] - tl[0]) * t1, tl[1] + (tr[1] - tl[1]) * t1];
    const pBL = [bl[0] + (br[0] - bl[0]) * t0, bl[1] + (br[1] - bl[1]) * t0];
    const pBR = [bl[0] + (br[0] - bl[0]) * t1, bl[1] + (br[1] - bl[1]) * t1];

    // Полоса — два треугольника, у каждого своё точное аффинное отображение.
    // Раньше полоса шла параллелограммом по трём углам, и четвёртый угол давал «лесенку» по краю.
    const sx0 = (u0 + (u1 - u0) * t0) * sw,
      sx1 = (u0 + (u1 - u0) * t1) * sw;
    // и по высоте на несколько клеток — так изгиб диагонали треугольника незаметен
    const nv = clamp(Math.ceil(Math.hypot(pBL[0] - pTL[0], pBL[1] - pTL[1]) / 45), 1, 8);
    const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    for (let j = 0; j < nv; j++) {
      const v0 = j / nv,
        v1 = (j + 1) / nv;
      const A = lerp(pTL, pBL, v0),
        B = lerp(pTR, pBR, v0),
        C = lerp(pTR, pBR, v1),
        D = lerp(pTL, pBL, v1);
      mediaTri(ctx, cv, A, B, C, [sx0, v0 * sh], [sx1, v0 * sh], [sx1, v1 * sh], shade);
      mediaTri(ctx, cv, A, C, D, [sx0, v0 * sh], [sx1, v1 * sh], [sx0, v1 * sh], shade);
    }
  }
}
// треугольник картинки: p — точки на экране, t — точки в картинке
function mediaTri(ctx, img, p0, p1, p2, t0, t1, t2, alpha = 1) {
  const cx = (p0[0] + p1[0] + p2[0]) / 3,
    cy = (p0[1] + p1[1] + p2[1]) / 3;
  const grow = (p) => {
    const dx = p[0] - cx,
      dy = p[1] - cy,
      L = Math.hypot(dx, dy) || 1;
    return [p[0] + (dx / L) * 0.6, p[1] + (dy / L) * 0.6];
  };
  const a = grow(p0),
    b = grow(p1),
    c = grow(p2);
  const den = (t1[0] - t0[0]) * (t2[1] - t0[1]) - (t2[0] - t0[0]) * (t1[1] - t0[1]);
  if (Math.abs(den) < 1e-9) return;
  const m11 = ((p1[0] - p0[0]) * (t2[1] - t0[1]) - (p2[0] - p0[0]) * (t1[1] - t0[1])) / den;
  const m12 = ((p1[1] - p0[1]) * (t2[1] - t0[1]) - (p2[1] - p0[1]) * (t1[1] - t0[1])) / den;
  const m21 = ((p2[0] - p0[0]) * (t1[0] - t0[0]) - (p1[0] - p0[0]) * (t2[0] - t0[0])) / den;
  const m22 = ((p2[1] - p0[1]) * (t1[0] - t0[0]) - (p1[1] - p0[1]) * (t2[0] - t0[0])) / den;
  const dx = p0[0] - m11 * t0[0] - m21 * t0[1],
    dy = p0[1] - m12 * t0[0] - m22 * t0[1];
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.lineTo(c[0], c[1]);
  ctx.closePath();
  ctx.clip();
  ctx.transform(m11, m12, m21, m22, dx, dy);
  ctx.globalAlpha = alpha;
  // рисуем только нужный кусок картинки (+1 px запаса)
  const x0 = Math.max(0, Math.floor(Math.min(t0[0], t1[0], t2[0])) - 1),
    x1 = Math.min(img.width, Math.ceil(Math.max(t0[0], t1[0], t2[0])) + 1);
  const y0 = Math.max(0, Math.floor(Math.min(t0[1], t1[1], t2[1])) - 1),
    y1 = Math.min(img.height, Math.ceil(Math.max(t0[1], t1[1], t2[1])) + 1);
  if (x1 > x0 && y1 > y0) ctx.drawImage(img, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
  ctx.restore();
}

function tickMedia() {
  if (!lastResult || mediaState.mode === "off") {
    mediaState.rafId = null;
    return;
  }
  if (v3.view === "plan") {
    updateMediaCanvas(lastResult);
    const imgEl = document.getElementById("svgMediaImg");
    if (imgEl) imgEl.setAttribute("href", mediaState.cv.toDataURL());
    else drawScreen(lastResult);
  } else if (!v3.animId) {
    draw3D(lastResult);
  }
  // Для живых режимов продолжаем анимацию (~25 FPS, чтобы не нагружать CPU)
  if (
    mediaState.mode === "neon" ||
    mediaState.mode === "space" ||
    mediaState.mode === "test" ||
    (mediaState.mode === "custom" && mediaState.customVid)
  ) {
    mediaState.rafId = setTimeout(() => requestAnimationFrame(tickMedia), 38);
  } else {
    mediaState.rafId = null;
  }
}

// Куда встанет кадр sw×sh в области W×H: contain — вписать, cover — заполнить,
// stretch — растянуть, pixel — 1:1. topLeft — для 1:1 от левого верхнего угла, иначе по центру.
function fitRect(sw, sh, W, H, mode, topLeft = false) {
  let w, h;
  if (mode === "stretch") {
    w = W;
    h = H;
  } else if (mode === "pixel") {
    w = sw;
    h = sh;
  } else {
    const k = mode === "cover" ? Math.max(W / sw, H / sh) : Math.min(W / sw, H / sh);
    w = sw * k;
    h = sh * k;
  }
  const tl = mode === "pixel" && topLeft;
  return { x: tl ? 0 : (W - w) / 2, y: tl ? 0 : (H - h) / 2, w, h, sx: w / sw, sy: h / sh };
}
const fitPlacement = (sw, sh, RX, RY) => fitRect(sw, sh, RX, RY, mediaState.fit, mediaState.anchor === "tl");
function updateFitInfo(rr) {
  const bar = $("fitbar"),
    on = mediaState.mode === "custom";
  bar.hidden = !on;
  document
    .querySelectorAll("#fitSeg button")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.fit === mediaState.fit)));
  document
    .querySelectorAll("#anchorSeg button")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.anchor === mediaState.anchor)));
  $("anchorSeg").hidden = mediaState.fit !== "pixel";
  const src = mediaState.customVid || mediaState.customImg,
    r = rr || lastResult,
    info = $("fitInfo");
  info.textContent = "";
  if (!on || !src || !r) return;
  const sw = src.videoWidth || src.naturalWidth,
    sh = src.videoHeight || src.naturalHeight;
  if (!sw || !sh) return;
  const p = fitPlacement(sw, sh, r.RX, r.RY);
  const b = document.createElement("b");
  b.textContent = `${src === mediaState.customVid ? "Видео" : "Картинка"} ${fmt(sw)}×${fmt(sh)} → экран ${fmt(r.RX)}×${fmt(r.RY)} px`;
  info.append(b);
  const pct = (k) => `${Math.round(k * 100)} %`;
  const parts = [];
  parts.push(
    Math.abs(p.sx - p.sy) < 0.005
      ? `масштаб ${pct(p.sx)}`
      : `масштаб ${pct(p.sx)} по ширине и ${pct(p.sy)} по высоте — пропорции искажены`,
  );
  const padX = Math.round(r.RX - p.w),
    padY = Math.round(r.RY - p.h);
  const tl = mediaState.fit === "pixel" && mediaState.anchor === "tl";
  // pad > 0 — чёрные поля, pad < 0 — кадр не влез и обрезан
  const side = (pad, both, one) =>
    pad > 0
      ? tl
        ? `чёрное поле ${fmt(pad)} px ${one}`
        : `чёрные поля по ${fmt(Math.round(pad / 2))} px ${both}`
      : pad < 0
        ? tl
          ? `обрезано ${fmt(-pad)} px ${one}`
          : `обрезано по ${fmt(Math.round(-pad / 2))} px ${both}`
        : "";
  const sx = side(padX, "слева и справа", "справа"),
    sy = side(padY, "сверху и снизу", "снизу");
  if (sx) parts.push(sx);
  if (sy) parts.push(sy);
  if (!sx && !sy && Math.abs(p.sx - p.sy) < 0.005) parts.push("кадр точно по экрану");
  info.append(": " + parts.join(", ") + ".");
}
document.querySelectorAll("#fitSeg button").forEach((b) =>
  b.addEventListener("click", () => {
    mediaState.fit = b.dataset.fit;
    redrawMedia();
  }),
);
document.querySelectorAll("#anchorSeg button").forEach((b) =>
  b.addEventListener("click", () => {
    mediaState.anchor = b.dataset.anchor;
    redrawMedia();
  }),
);
function redrawMedia() {
  updateFitInfo();
  if (!lastResult) return;
  updateMediaCanvas(lastResult);
  if (v3.view === "plan") drawScreen(lastResult);
  else draw3D(lastResult);
}
function setMediaMode(mode) {
  mediaState.mode = mode;
  document.querySelectorAll("#mediabar button[data-media]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.media === mode));
  });
  $("uploadLbl").classList.toggle("active", mode === "custom");
  updateFitInfo();
  if (mediaState.rafId) {
    clearTimeout(mediaState.rafId);
    mediaState.rafId = null;
  }
  if (lastResult) {
    if (v3.view === "plan") drawScreen(lastResult);
    else draw3D(lastResult);
    if (mode !== "off") tickMedia();
  }
}

document.querySelectorAll("#mediabar button[data-media]").forEach((b) => {
  b.addEventListener("click", () => setMediaMode(b.dataset.media));
});

$("mediaUpload").addEventListener("change", (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  if (mediaState.customVid) {
    mediaState.customVid.pause();
    mediaState.customVid = null;
  }
  mediaState.customImg = null;
  if (file.type.startsWith("video/")) {
    const vid = document.createElement("video");
    vid.src = url;
    vid.muted = true;
    vid.loop = true;
    vid.playsInline = true;
    vid.addEventListener("loadeddata", () => {
      vid.play().catch(() => {});
      mediaState.customVid = vid;
      setMediaMode("custom");
      toast("Видео загружено на экран");
    });
  } else {
    const img = new Image();
    img.onload = () => {
      mediaState.customImg = img;
      setMediaMode("custom");
      toast("Изображение загружено на экран");
    };
    img.src = url;
  }
});

$("mapToggleBtn").addEventListener("click", () => {
  v3.showMapping = !v3.showMapping;
  $("mapToggleBtn").setAttribute("aria-pressed", String(v3.showMapping));
  if (lastResult) {
    if (v3.view === "plan") drawScreen(lastResult);
    else draw3D(lastResult);
  }
});
$("zoomInBtn").addEventListener("click", () => setZoom3D((v3.zoom || 1) * 1.2));
$("zoomOutBtn").addEventListener("click", () => setZoom3D((v3.zoom || 1) / 1.2));
$("zoomVal").addEventListener("click", () => setZoom3D(1));

// ---------- Кнопки шага «−» / «+» внутри всех полей размера ----------
(function initSteppers() {
  for (const [key, g] of Object.entries(GROUPS)) {
    g.inputs.forEach((inp, axis) => {
      const wrap = document.createElement("div");
      wrap.className = "stepwrap";
      inp.parentNode.insertBefore(wrap, inp);
      wrap.append(inp);
      const btns = document.createElement("div");
      btns.className = "stepbtns";
      for (const dir of [-1, 1]) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "stepbtn";
        b.tabIndex = -1;
        b.title = (dir > 0 ? "Увеличить" : "Уменьшить") + " на 1 шаг кратности";
        b.textContent = dir > 0 ? "+" : "−";
        b.addEventListener("click", () => {
          const m = getMod();
          const cab = CABINETS[cabinetSel.value] || null;
          const unit = key === "mm" ? m.size[axis] : key === "px" ? m.res[axis] : 1;
          const perCab = cab ? cab[axis] / m.size[axis] : 1;
          const step = unit * perCab;
          const cur = readValue(inp, key === "mm");
          let next;
          if (cur.value) {
            const k = Math.round(cur.value / step);
            next = Math.max(step, (k + dir) * step);
          } else {
            next = step * (axis === 0 ? 6 : 4);
          }
          inp.value = Math.round(next * 1000) / 1000;
          const other = g.inputs[1 - axis];
          if (!readValue(other, key === "mm").value) {
            const unitO = key === "mm" ? m.size[1 - axis] : key === "px" ? m.res[1 - axis] : 1;
            const perCabO = cab ? cab[1 - axis] / m.size[1 - axis] : 1;
            other.value = Math.round(unitO * perCabO * (1 - axis === 0 ? 6 : 4) * 1000) / 1000;
          }
          setSource(key);
          notice = "";
          calculate();
          if (mediaState.mode !== "off" && !mediaState.rafId) tickMedia();
        });
        btns.append(b);
      }
      wrap.append(btns);
    });
  }
})();

// ---------- Быстрые пресеты-примеры ----------
const PRESET_DEMOS = {
  fhd: () => {
    modRotated = false;
    setKind("std");
    moduleSel.value = "Q1.53";
    fillCabinets();
    wiring.mode = null;
    cabinetSel.value = "";
    GROUPS.mm.inputs[0].value = "3200";
    GROUPS.mm.inputs[1].value = "1600";
    setSource("mm");
    notice = "";
    calculate();
    setView("front");
    if (mediaState.mode !== "off") tickMedia();
  },
  stage: () => {
    modRotated = false;
    setKind("std");
    moduleSel.value = "DM 2.6";
    fillCabinets();
    wiring.mode = null;
    cabinetSel.value = "500×500 мм";
    GROUPS.mm.inputs[0].value = "5000";
    GROUPS.mm.inputs[1].value = "2500";
    setSource("mm");
    notice = "";
    calculate();
    setView("front");
    if (mediaState.mode !== "off") tickMedia();
  },
  arc: () => {
    setKind("soft");
    moduleSel.value = softName(BMODS.find((x) => x.id === "in25"));
    fillCabinets();
    cabinetSel.value = "";
    wiring.mode = null;
    bstate.shape = "arc";
    bstate.dirArc = "concave";
    bstate.angle = 65;
    GROUPS.mm.inputs[0].value = "4800";
    GROUPS.mm.inputs[1].value = "1920";
    setSource("mm");
    notice = "";
    calculate();
    setView("front");
    if (mediaState.mode !== "off") tickMedia();
  },
  ring: () => {
    setKind("soft");
    moduleSel.value = softName(BMODS.find((x) => x.id === "in25"));
    fillCabinets();
    cabinetSel.value = "";
    wiring.mode = null;
    bstate.shape = "ring";
    bstate.dirRing = "convex";
    GROUPS.mm.inputs[0].value = "4800";
    GROUPS.mm.inputs[1].value = "2240";
    setSource("mm");
    notice = "";
    calculate();
    setView("front");
    if (mediaState.mode !== "off") tickMedia();
  },
};

document.querySelectorAll(".pbtn[data-preset]").forEach((b) => {
  b.addEventListener("click", () => {
    const fn = PRESET_DEMOS[b.dataset.preset];
    if (fn) fn();
  });
});

// ---------- Ссылка на расчёт и Печать / PDF ----------
$("printBtn").addEventListener("click", () => window.print());

// Параметры текущего экрана → строка (для ссылки и для экранов сцены)
function buildParams(withView = true) {
  const p = new URLSearchParams();
  p.set("kind", bstate.kind);
  p.set("mod", moduleSel.value);
  if (modRotated) p.set("rot", "1");
  if (cabinetSel.value) p.set("cab", cabinetSel.value);
  p.set("w", String(lastResult.W));
  p.set("h", String(lastResult.H));
  p.set("shape", bstate.shape);
  if (bstate.shape === "arc") {
    p.set("dir", bstate.dirArc);
    if (bstate.angle != null) p.set("ang", String(Math.round(bstate.angle * 10) / 10));
    if (bstate.alpha != null) p.set("alp", String(bstate.alpha));
  } else if (bstate.shape === "ring") {
    p.set("dir", bstate.dirRing);
  }
  if (withView) p.set("view", v3.view);
  p.set("card", cardModelSel.value);
  if (wiring.mode) p.set("cm", wiring.mode);
  if (wiring.snake !== "h") p.set("snake", wiring.snake);
  if (wiring.bits !== 8) p.set("bits", String(wiring.bits));
  if (wiring.safe) p.set("safe", "1");
  if (wiring.mapSide === "back") p.set("mside", "back");
  if (bstate.margin !== 20) p.set("bm", String(bstate.margin));
  if (bstate.thick) p.set("bt", String(bstate.thick));
  if (bstate.ringRef !== "screen") p.set("ref", bstate.ringRef);
  if (Number.isFinite(bstate.custom.rIn)) p.set("cri", String(bstate.custom.rIn));
  if (Number.isFinite(bstate.custom.rOut)) p.set("cro", String(bstate.custom.rOut));
  if (wiring.manual && wiring.assign) {
    // ручная раскладка: «порт*сколько карт подряд»
    const rl = [];
    let k = 0;
    while (k < wiring.assign.length) {
      let n = 1;
      while (k + n < wiring.assign.length && wiring.assign[k + n] === wiring.assign[k]) n++;
      rl.push(n > 1 ? wiring.assign[k] + "*" + n : String(wiring.assign[k]));
      k += n;
    }
    p.set("man", rl.join("."));
  }
  const hm = Object.entries(wiring.hubMap).map(([k, a]) => k + ":" + a.join("."));
  if (hm.length) p.set("hm", hm.join(";"));
  return p;
}
$("shareBtn").addEventListener("click", () => {
  if (!lastResult) return;
  const p = buildParams();
  const shareUrl = location.origin + location.pathname + "#" + p.toString();
  try {
    history.replaceState(null, "", "#" + p.toString());
    navigator.clipboard.writeText(shareUrl).then(
      () => toast("Ссылка на расчёт скопирована"),
      () => toast("Параметры сохранены в адресной строке"),
    );
  } catch (e) {
    toast("Параметры сохранены в адресной строке");
  }
});

// Восстановление из URL-хэша или запуск демо-экрана при старте
