// Контент сцены: слои на холсте, свой контент экранов, транспорт
// Часть калькулятора LED-экранов. Файлы подключаются по порядку номеров и работают в общей области видимости.

// =====================================================================
//  КОНТЕНТ СЦЕНЫ: слои контента на холсте (как клипы в Resolume) и свой контент у экрана.
//  Файлы в ссылку/файл сцены не помещаются — сохраняем только имена и места, при открытии
//  подсказываем, что загрузить заново.
// =====================================================================
const CL_MAX_PIX = 40e6; // больше — уменьшаем картинку при загрузке (браузер может не открыть)
const CL_MAX_SIDE = 8192;
let clSeq = 1;
const clReady = (el) =>
  !!el &&
  (el.tagName === "VIDEO" ? el.readyState >= 2 : el.tagName === "CANVAS" || (el.complete && el.naturalWidth > 0));
const clSize = (el) =>
  el.tagName === "VIDEO"
    ? [el.videoWidth, el.videoHeight]
    : el.tagName === "CANVAS"
      ? [el.width, el.height]
      : [el.naturalWidth, el.naturalHeight];

// загрузка файла → элемент (картинка/видео). Неподдерживаемый формат — честное сообщение
function clLoadFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file),
      name = file.name || "файл";
    const isVid = (file.type || "").startsWith("video/") || /\.(mp4|m4v|webm|mov|mkv|avi)$/i.test(name);
    if (isVid) {
      const v = document.createElement("video");
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      v.preload = "auto";
      v.src = url;
      const fail = () =>
        reject(
          new Error(
            `«${name}»: браузер не может воспроизвести этот видеоформат. DXV, HAP и ProRes из медиасерверов не поддерживаются — для превью сконвертируйте в MP4 (H.264) или WebM.`,
          ),
        );
      v.addEventListener("error", fail, { once: true });
      v.addEventListener(
        "loadeddata",
        () => {
          if (!v.videoWidth) return fail();
          resolve({ el: v, type: "vid", name });
        },
        { once: true },
      );
    } else {
      const im = new Image();
      im.onerror = () => reject(new Error(`«${name}»: не удалось открыть картинку.`));
      im.onload = () => {
        const w = im.naturalWidth,
          h = im.naturalHeight;
        if (w * h > CL_MAX_PIX || Math.max(w, h) > CL_MAX_SIDE) {
          // огромная картинка — уменьшаем для превью
          const k = Math.min(CL_MAX_SIDE / Math.max(w, h), Math.sqrt(CL_MAX_PIX / (w * h)));
          const c = document.createElement("canvas");
          c.width = Math.round(w * k);
          c.height = Math.round(h * k);
          c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
          c.dataset.orig = `${w}×${h}`;
          resolve({ el: c, type: "img", name, shrunk: `${w}×${h}` });
        } else resolve({ el: im, type: "img", name });
      };
      im.src = url;
    }
  });
}
function clStart(el) {
  if (el && el.tagName === "VIDEO" && !scene.paused)
    el.play().catch(() => {
      scene.blocked = true;
      renderClipBar();
    });
}
const allVideos = () =>
  scene.clips
    .filter((c) => c.el && c.type === "vid")
    .map((c) => c.el)
    .concat(scene.screens.filter((s) => s.media && s.media.el && s.media.type === "vid").map((s) => s.media.el));
function scHasVideo() {
  return allVideos().length > 0;
}
function scVideoKick() {
  if (scene._vloop || !scHasVideo()) return;
  scene._vloop = true;
  scVideoLoop();
}
function scVideoLoop() {
  if (!scene.on || !scHasVideo() || document.hidden) {
    scene._vloop = false;
    return;
  }
  if (!scene.paused) {
    if (scene.tab === "3d") draw3DScene();
    else drawHolst();
  }
  setTimeout(() => requestAnimationFrame(scVideoLoop), 50);
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && scene.on) scVideoKick();
});
function scTransport(cmd) {
  const vids = allVideos();
  if (cmd === "restart") {
    vids.forEach((v) => {
      v.currentTime = 0;
    });
    scene.paused = false;
  } else scene.paused = cmd === "pause";
  scene.blocked = false;
  vids.forEach((v) => {
    if (scene.paused) v.pause();
    else
      v.play().catch(() => {
        scene.blocked = true;
      });
  });
  renderClipBar();
  scVideoKick();
  if (scene.tab === "3d") draw3DScene();
  else drawHolst();
}

// ---------- слои контента на холсте ----------
function clFitRect(el, mode) {
  // место нового слоя: в рамке входа/холста
  const [sw, sh] = clSize(el),
    fr = scFrame();
  if (mode === "pixel" || !fr.w) return { x: 0, y: 0, w: sw, h: sh };
  const p = fitRect(sw, sh, fr.w, fr.h, mode);
  const w = Math.round(p.w),
    h = Math.round(p.h);
  return { x: Math.round((fr.w - w) / 2), y: Math.round((fr.h - h) / 2), w, h };
}
async function clAddFiles(files) {
  const list = [...files];
  if (!list.length) return;
  for (const f of list) {
    // загружаем вместо «пропавшего» слоя с тем же именем (открытая сцена ждёт файлы)
    const wait = scene.clips.find((c) => !c.el && c.name === f.name);
    try {
      const r = await clLoadFile(f);
      if (wait) {
        Object.assign(wait, { el: r.el, type: r.type, shrunk: r.shrunk });
        clStart(r.el);
        scene.clipSel = wait.id;
      } else {
        const c = Object.assign(
          { id: clSeq++, name: r.name, type: r.type, el: r.el, shrunk: r.shrunk, hidden: false },
          clFitRect(r.el, "contain"),
        );
        scene.clips.push(c);
        clStart(r.el);
        scene.clipSel = c.id;
      }
      if (r.shrunk) toast(`«${r.name}» ${r.shrunk} — слишком большая, для превью уменьшена`);
    } catch (err) {
      toast(err.message);
    }
  }
  if (allVideos().length > 4) toast("Много видео одновременно — превью может подтормаживать");
  scene.edit = "content";
  renderScene();
  scVideoKick();
  sceneSave();
}
const clGet = (id) => scene.clips.find((c) => c.id === id);
function clRemove(id) {
  const c = clGet(id);
  if (!c) return;
  if (c.el && c.type === "vid") c.el.pause();
  scene.clips = scene.clips.filter((x) => x !== c);
  if (scene.clipSel === id) scene.clipSel = scene.clips.length ? scene.clips[scene.clips.length - 1].id : null;
  renderScene();
  sceneSave();
}
function clMove(id, dir) {
  // порядок: выше в списке — поверх
  const i = scene.clips.findIndex((c) => c.id === id),
    j = i + dir;
  if (i < 0 || j < 0 || j >= scene.clips.length) return;
  [scene.clips[i], scene.clips[j]] = [scene.clips[j], scene.clips[i]];
  renderScene();
  sceneSave();
}
// композиция: все видимые слои на одном холсте (размер рамки входа, уменьшенный для превью)
function scComposite() {
  const vis = scene.clips.filter((c) => c.el && !c.hidden && clReady(c.el));
  if (!vis.length) return null;
  const fr = scFrame(),
    W = Math.max(1, fr.w),
    H = Math.max(1, fr.h),
    k = Math.min(1, 2048 / Math.max(W, H));
  if (!scene._comp) scene._comp = document.createElement("canvas");
  const c = scene._comp,
    cw = Math.max(1, Math.round(W * k)),
    ch = Math.max(1, Math.round(H * k));
  if (scene._compT === scene.frameNo && c.width === cw && c.height === ch) return { c, k };
  if (c.width !== cw || c.height !== ch) {
    c.width = cw;
    c.height = ch;
  }
  const g = c.getContext("2d");
  g.fillStyle = "#000";
  g.fillRect(0, 0, cw, ch);
  for (const cl of vis) g.drawImage(cl.el, cl.x * k, cl.y * k, cl.w * k, cl.h * k);
  scene._compT = scene.frameNo;
  return { c, k };
}
// свой контент экрана в текстуру: вписать / заполнить / растянуть / 1:1 — от родного разрешения экрана
function scDrawOwnMedia(g, s, tw, th) {
  const el = s.media.el,
    [sw, sh] = clSize(el),
    RX = s.m.RX,
    RY = s.m.RY;
  const { x, y, w, h } = fitRect(sw, sh, RX, RY, s.media.fit || "contain"),
    kx = tw / RX,
    ky = th / RY;
  g.fillStyle = "#000";
  g.fillRect(0, 0, tw, th);
  g.save();
  g.beginPath();
  g.rect(0, 0, tw, th);
  g.clip();
  g.drawImage(el, x * kx, y * ky, w * kx, h * ky);
  g.restore();
}
async function scSetScreenMedia(sc, file) {
  try {
    const r = await clLoadFile(file);
    if (sc.media && sc.media.el && sc.media.type === "vid") sc.media.el.pause();
    sc.media = { el: r.el, type: r.type, name: r.name, fit: (sc.media && sc.media.fit) || "contain" };
    clStart(r.el);
    if (r.shrunk) toast(`«${r.name}» ${r.shrunk} — слишком большая, для превью уменьшена`);
  } catch (err) {
    toast(err.message);
  }
  renderScene();
  scVideoKick();
  sceneSave();
}
function scClearScreenMedia(sc) {
  if (sc.media && sc.media.el && sc.media.type === "vid") sc.media.el.pause();
  sc.media = null;
  sc._texKey = null;
  renderScene();
  sceneSave();
}

// ---------- панель контента ----------
function renderClipBar() {
  const bar = $("scClipBar");
  if (!bar) return;
  document
    .querySelectorAll("#scEditSeg button")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === scene.edit)));
  bar.hidden = scene.edit !== "content" || scene.tab !== "canvas";
  // транспорт
  const vids = allVideos();
  $("scTransport").hidden = !vids.length;
  $("scPlay").textContent = scene.paused || scene.blocked ? "▶" : "⏸";
  $("scPlay").title = scene.blocked
    ? "Браузер не дал запустить видео сам — нажмите ▶"
    : scene.paused
      ? "Запустить все видео"
      : "Пауза всех видео";
  $("scPlay").classList.toggle("warn", !!scene.blocked);
  // список слоёв
  const list = $("scClipList");
  list.innerHTML = "";
  if (!scene.clips.length) {
    const e = document.createElement("span");
    e.className = "hint";
    e.textContent = "Слоёв нет — добавьте картинки или видео. Каждый слой можно двигать и растягивать на холсте.";
    list.append(e);
  }
  [...scene.clips].reverse().forEach((c) => {
    // сверху — верхний слой
    const row = document.createElement("div");
    row.className = "clrow" + (c.id === scene.clipSel ? " sel" : "") + (!c.el ? " miss" : "");
    row.innerHTML = `<button type="button" class="clname"></button><button type="button" class="ico" data-a="up" title="Выше">↑</button><button type="button" class="ico" data-a="down" title="Ниже">↓</button><button type="button" class="ico" data-a="vis" title="Скрыть / показать"></button><button type="button" class="ico" data-a="del" title="Удалить слой">✕</button>`;
    const nb = row.querySelector(".clname");
    nb.textContent =
      (c.type === "vid" ? "🎞 " : "🖼 ") + c.name + (c.el ? ` · ${c.w}×${c.h}` : " — загрузите файл заново");
    row.querySelector('[data-a="vis"]').textContent = c.hidden ? "◌" : "👁";
    const idx = scene.clips.indexOf(c);
    row.querySelector('[data-a="up"]').disabled = idx === scene.clips.length - 1; // уже верхний
    row.querySelector('[data-a="down"]').disabled = idx === 0; // уже нижний
    nb.addEventListener("click", () => {
      scene.clipSel = c.id;
      if (!c.el) {
        scene._waitClip = c.id;
        $("scClipAdd").click();
      }
      renderScene();
    });
    row.querySelector('[data-a="up"]').addEventListener("click", () => clMove(c.id, 1));
    row.querySelector('[data-a="down"]').addEventListener("click", () => clMove(c.id, -1));
    row.querySelector('[data-a="vis"]').addEventListener("click", () => {
      c.hidden = !c.hidden;
      renderScene();
      sceneSave();
    });
    row.querySelector('[data-a="del"]').addEventListener("click", () => clRemove(c.id));
    list.append(row);
  });
  // поля выбранного слоя
  const c = clGet(scene.clipSel),
    f = $("scClipFields");
  f.hidden = !c || !c.el;
  if (c && c.el) {
    for (const [id, v] of [
      ["clX", c.x],
      ["clY", c.y],
      ["clW", c.w],
      ["clH", c.h],
    ])
      if (document.activeElement !== $(id)) $(id).value = String(Math.round(v));
    const [sw, sh] = clSize(c.el);
    $("clInfo").textContent =
      `файл ${c.shrunk || `${sw}×${sh}`} · масштаб ${Math.round((c.w / sw) * 100)}×${Math.round((c.h / sh) * 100)} %`;
  }
}
function clFitSel(mode) {
  const c = clGet(scene.clipSel);
  if (!c || !c.el) return;
  Object.assign(c, clFitRect(c.el, mode));
  renderScene();
  sceneSave();
}

// ---------- мышь на холсте в режиме «Контент» ----------
function clHit(e) {
  const r = $("scHolst").getBoundingClientRect();
  const px = (e.clientX - r.left - scV.ox) / scV.k,
    py = (e.clientY - r.top - scV.oy) / scV.k;
  for (let i = scene.clips.length - 1; i >= 0; i--) {
    const c = scene.clips[i];
    if (!c.el || c.hidden) continue;
    if (px >= c.x && px <= c.x + c.w && py >= c.y && py <= c.y + c.h) return { c, px, py };
  }
  return { c: null, px, py };
}
function clHandleAt(e) {
  const c = clGet(scene.clipSel);
  if (!c || !c.el || c.hidden) return null;
  const r = $("scHolst").getBoundingClientRect(),
    mx = e.clientX - r.left,
    my = e.clientY - r.top;
  const x0 = scV.ox + c.x * scV.k,
    y0 = scV.oy + c.y * scV.k,
    x1 = x0 + c.w * scV.k,
    y1 = y0 + c.h * scV.k,
    t = 7;
  if (mx < x0 - t || mx > x1 + t || my < y0 - t || my > y1 + t) return null;
  const v = Math.abs(my - y0) <= t ? "n" : Math.abs(my - y1) <= t ? "s" : "";
  const h = Math.abs(mx - x0) <= t ? "w" : Math.abs(mx - x1) <= t ? "e" : "";
  return v + h || null;
}
{
  const cv = $("scHolst");
  let d = null;
  const edges = (c) => {
    // к чему прилипают края слоя: рамка входа, экраны, другие слои
    const fr = scFrame(),
      xs = [0, fr.w],
      ys = [0, fr.h];
    for (const s of scene.screens)
      if (s.m) {
        xs.push(s.cv.x, s.cv.x + LW(s));
        ys.push(s.cv.y, s.cv.y + LH(s));
      }
    for (const o of scene.clips)
      if (o !== c && o.el && !o.hidden) {
        xs.push(o.x, o.x + o.w);
        ys.push(o.y, o.y + o.h);
      }
    return { xs, ys };
  };
  cv.addEventListener(
    "pointerdown",
    (e) => {
      if (scene.edit !== "content") return;
      e.stopImmediatePropagation();
      const hd = clHandleAt(e),
        c0 = clGet(scene.clipSel);
      if (hd) {
        d = { hd, c: c0, x0: c0.x, y0: c0.y, w0: c0.w, h0: c0.h };
        cv.setPointerCapture(e.pointerId);
        return;
      }
      const h = clHit(e);
      if (!h.c) {
        if (scene.clipSel !== null) {
          scene.clipSel = null;
          renderScene();
        }
        return;
      }
      scene.clipSel = h.c.id;
      d = { move: true, c: h.c, dx: h.px - h.c.x, dy: h.py - h.c.y };
      cv.setPointerCapture(e.pointerId);
      renderClipBar();
      drawHolst();
    },
    { capture: true },
  );
  cv.addEventListener(
    "pointermove",
    (e) => {
      if (scene.edit !== "content") return;
      e.stopImmediatePropagation();
      if (!d) {
        const hd = clHandleAt(e);
        cv.style.cursor = hd ? HANDLE_CURSOR[hd] : clHit(e).c ? "grab" : "default";
        return;
      }
      const r = cv.getBoundingClientRect(),
        px = (e.clientX - r.left - scV.ox) / scV.k,
        py = (e.clientY - r.top - scV.oy) / scV.k,
        th = 8 / scV.k;
      const { xs, ys } = edges(d.c),
        snap = (v, list) => {
          for (const q of list) if (Math.abs(v - q) < th) return q;
          return v;
        };
      if (d.move) {
        let x = px - d.dx,
          y = py - d.dy;
        // прилипаем левым/правым и верхним/нижним краем
        const sx = snap(x, xs),
          sx2 = snap(x + d.c.w, xs) - d.c.w,
          sy = snap(y, ys),
          sy2 = snap(y + d.c.h, ys) - d.c.h;
        x = sx !== x ? sx : sx2;
        y = sy !== y ? sy : sy2;
        d.c.x = Math.round(x);
        d.c.y = Math.round(y);
      } else {
        const [sw, sh] = clSize(d.c.el);
        const q = resizeByHandle(d, d.hd, px, py, e, {
          snapX: xs,
          snapY: ys,
          natW: sw,
          natH: sh,
          th,
          clampZero: false,
        });
        Object.assign(d.c, { x: q.L, y: q.T, w: q.w, h: q.h });
      }
      d.moved = true;
      drawHolst();
      renderClipBar();
    },
    { capture: true },
  );
  const up = (e) => {
    if (scene.edit !== "content") return;
    e.stopImmediatePropagation();
    if (d && d.moved) sceneSave();
    d = null;
  };
  cv.addEventListener("pointerup", up, { capture: true });
  cv.addEventListener("pointercancel", up, { capture: true });
}
// рисуем слои на холсте: в режиме «Контент» — ярко, с рамками и ручками; в режиме «Экраны» — фоном
function drawHolstClips(ctx, X, Y, k, editing) {
  if (!editing) {
    const comp = scComposite(),
      fr = scFrame();
    if (comp) {
      ctx.save();
      ctx.globalAlpha = 0.4;
      ctx.drawImage(comp.c, X(0), Y(0), fr.w * k, fr.h * k);
      ctx.restore();
    }
    return;
  }
  for (const c of scene.clips) {
    if (!c.el || c.hidden) continue;
    const sel = c.id === scene.clipSel,
      x = X(c.x),
      y = Y(c.y),
      w = c.w * k,
      h = c.h * k;
    ctx.save();
    ctx.strokeStyle = sel ? "#FFD43B" : "rgba(255,212,59,.55)";
    ctx.lineWidth = sel ? 2 : 1;
    ctx.setLineDash(sel ? [] : [5, 4]);
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
    ctx.font = "600 11px IBM Plex Sans, sans-serif";
    const lab = c.name.length > 28 ? c.name.slice(0, 26) + "…" : c.name,
      tw = ctx.measureText(lab).width + 8;
    ctx.fillStyle = sel ? "#FFD43B" : "rgba(255,212,59,.75)";
    ctx.fillRect(x, y - 16, tw, 15);
    ctx.fillStyle = "#16202B";
    ctx.textAlign = "left";
    ctx.fillText(lab, x + 4, y - 5);
    if (sel) {
      ctx.fillStyle = "#FFD43B";
      ctx.strokeStyle = "#16202B";
      ctx.lineWidth = 1.5;
      for (const fx of [0, 0.5, 1])
        for (const fy of [0, 0.5, 1]) {
          if (fx === 0.5 && fy === 0.5) continue;
          ctx.beginPath();
          ctx.rect(x + w * fx - 5, y + h * fy - 5, 10, 10);
          ctx.fill();
          ctx.stroke();
        }
    }
  }
}
// чего не хватает после открытия сцены
function scMissingMedia() {
  return scene.clips
    .filter((c) => !c.el)
    .map((c) => c.name)
    .concat(scene.screens.filter((s) => s.media && !s.media.el).map((s) => `${s.media.name} (экран «${s.name}»)`));
}

// ---------- кнопки ----------
$("scClipAdd").addEventListener("change", (e) => {
  const files = [...(e.target.files || [])];
  e.target.value = "";
  const wait = scene._waitClip && clGet(scene._waitClip);
  scene._waitClip = null;
  if (wait && files.length === 1 && !wait.el) {
    // загрузка вместо «пропавшего» слоя — сохраняем его место
    clLoadFile(files[0]).then(
      (r) => {
        Object.assign(wait, { el: r.el, type: r.type, shrunk: r.shrunk });
        clStart(r.el);
        renderScene();
        scVideoKick();
        sceneSave();
      },
      (err) => toast(err.message),
    );
    return;
  }
  clAddFiles(files);
});
$("scMedia").addEventListener("change", (e) => {
  const files = [...(e.target.files || [])];
  e.target.value = "";
  clAddFiles(files);
});
$("scMediaOff").addEventListener("click", () => {
  if (!confirm("Убрать весь контент — слои холста и контент экранов?")) return;
  allVideos().forEach((v) => v.pause());
  scene.clips = [];
  scene.clipSel = null;
  scene.screens.forEach((s) => {
    s.media = null;
    s._texKey = null;
  });
  renderScene();
  sceneSave();
});
document.querySelectorAll("#scEditSeg button").forEach((b) =>
  b.addEventListener("click", () => {
    scene.edit = b.dataset.v;
    renderScene();
  }),
);
$("scPlay").addEventListener("click", () => scTransport(scene.paused || scene.blocked ? "play" : "pause"));
$("scRestart").addEventListener("click", () => scTransport("restart"));
for (const [id, k] of [
  ["clX", "x"],
  ["clY", "y"],
  ["clW", "w"],
  ["clH", "h"],
])
  $(id).addEventListener("change", () => {
    const c = clGet(scene.clipSel),
      v = parseNum($(id).value);
    if (!c || !Number.isFinite(v)) return renderScene();
    c[k] = Math.round(k === "w" || k === "h" ? Math.max(8, v) : v);
    renderScene();
    sceneSave();
  });
$("clFitC").addEventListener("click", () => clFitSel("contain"));
$("clFitV").addEventListener("click", () => clFitSel("cover"));
$("clFitS").addEventListener("click", () => clFitSel("stretch"));
$("clFit1").addEventListener("click", () => {
  const c = clGet(scene.clipSel);
  if (!c || !c.el) return;
  const [sw, sh] = clSize(c.el);
  c.w = sw;
  c.h = sh;
  renderScene();
  sceneSave();
});
