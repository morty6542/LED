// 3D изогнутого экрана
// Часть калькулятора LED-экранов. Файлы подключаются по порядку номеров и работают в общей области видимости.

// =====================================================================
//  3D изогнутого экрана. Экран режется по ширине на узкие полосы
//  (по стыкам модулей, карт и через каждые ~3° дуги); полосы, контроллер
//  и человек рисуются от дальних к ближним.
// =====================================================================
// Линия светодиодов в плане: u — мм по ширине слева (как видно спереди) → x, z и нормаль к светодиодам
function bendPlan(b, W) {
  const concave = b.dir === "concave";
  if (!b.rigid) {
    const R = b.R;
    return (u) => {
      const p = (u - W / 2) / R,
        s = Math.sin(p),
        c = Math.cos(p);
      return concave ? { x: R * s, z: -R * c, nx: -s, nz: c } : { x: R * s, z: R * c, nx: s, nz: c };
    };
  }
  const pf = profile(b),
    lenA = b.lenA;
  const J = pf.pts.map((p) => [p[0], concave ? -p[1] : p[1]]);
  const segN = J.slice(0, -1).map((a, k) => {
    const c = J[k + 1];
    let nx = -(c[1] - a[1]),
      nz = c[0] - a[0];
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    const dot = (-(a[0] + c[0]) / 2) * nx - ((a[1] + c[1]) / 2) * nz; // к центру круга (0, 0)?
    if (dot > 0 !== concave) {
      nx = -nx;
      nz = -nz;
    }
    return [nx, nz];
  });
  return (u, seg) => {
    const k = seg != null ? seg : clamp(Math.floor(u / lenA + 1e-9), 0, J.length - 2);
    const t = clamp(u / lenA - k, 0, 1),
      a = J[k],
      c = J[k + 1];
    return { x: a[0] + (c[0] - a[0]) * t, z: a[1] + (c[1] - a[1]) * t, nx: segN[k][0], nz: segN[k][1], seg: k };
  };
}

function draw3DCurved(r, b) {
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
  const W = r.W,
    H = r.H,
    D = Math.min(120, Math.max(50, Math.min(W, H) * 0.04));
  if (typeof mediaState !== "undefined" && mediaState.mode !== "off") updateMediaCanvas(r);
  const px2mm = r.m.size[0] / r.m.res[0],
    py2mm = r.m.size[1] / r.m.res[1];

  // план: сдвигаем так, чтобы самая передняя точка была на z = 0
  const at0 = bendPlan(b, W);
  let xmin = Infinity,
    xmax = -Infinity,
    zmin = Infinity,
    zmax = -Infinity;
  for (let i = 0; i <= 96; i++) {
    const p = at0((W * i) / 96);
    xmin = Math.min(xmin, p.x, p.x - p.nx * D);
    xmax = Math.max(xmax, p.x, p.x - p.nx * D);
    zmin = Math.min(zmin, p.z, p.z - p.nz * D);
    zmax = Math.max(zmax, p.z);
  }
  const dz = zmax;
  zmin -= dz;
  zmax = 0;
  const at = (u, seg) => {
    const p = at0(u, seg);
    p.z -= dz;
    return p;
  };
  const closed = b.ring && !(b.gap > 0);
  const ringConvex = b.ring && b.dir === "convex";
  const personX = xmax + Math.max(500, (xmax - xmin) * 0.05) + 300;
  const ctrl = ringConvex ? { x: 0, z: (zmin + zmax) / 2 } : { x: 0, z: zmin - Math.max(900, H * 0.25) };

  const cx = (xmin + personX + 300) / 2,
    cy = Math.max(H, 1750) / 2,
    cz = (Math.min(zmin, ctrl.z) + zmax) / 2;
  const span = Math.max(xmax - xmin + 2000, H * 1.4, 3000, (zmax - zmin) * 1.3);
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
  const trN = (nx, nz) => {
    const x1 = nx * cyw + nz * syw,
      z1 = -nx * syw + nz * cyw;
    return [x1, -z1 * sp, z1 * cp];
  };
  const pr = (p) => {
    const d = dist - p[2];
    return [p[0] / d, -p[1] / d, d];
  };
  const P = (x, y, z) => pr(tr(x, y, z));
  // вписываем в кадр
  const key = [];
  for (let i = 0; i <= 24; i++) {
    const p = at((W * i) / 24);
    key.push([p.x, 0, p.z], [p.x, H, p.z], [p.x - p.nx * D, H, p.z - p.nz * D]);
  }
  key.push([personX, 2050, zmax], [personX, 0, zmax], [ctrl.x, 0, ctrl.z], [xmin - 600, 0, zmax + 900]);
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
  const line = (a, c, col, lw) => {
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(c[0], c[1]);
    ctx.strokeStyle = col;
    ctx.lineWidth = lw || 1;
    ctx.stroke();
  };
  // px экрана на мм в середине экрана — для толщины линий и отступов
  const mid0 = at(W / 2),
    kx =
      Math.hypot(...[0, 1].map((i) => S(mid0.x + 500, H / 2, mid0.z)[i] - S(mid0.x - 500, H / 2, mid0.z)[i])) / 1000 ||
      0.01;
  const ky = Math.hypot(...[0, 1].map((i) => S(mid0.x, H, mid0.z)[i] - S(mid0.x, 0, mid0.z)[i])) / H || 0.01;

  // пол с сеткой по 1 м
  const fx0 = Math.floor((xmin - 1500) / 1000) * 1000,
    fx1 = Math.ceil((personX + 1200) / 1000) * 1000;
  const fz0 = Math.floor((Math.min(zmin, ctrl.z) - 800) / 1000) * 1000,
    fz1 = 2000;
  poly([S(fx0, 0, fz0), S(fx1, 0, fz0), S(fx1, 0, fz1), S(fx0, 0, fz1)], "#E2E7EC");
  ctx.globalAlpha = 0.55;
  for (let x = fx0; x <= fx1; x += 1000) line(S(x, 0, fz0), S(x, 0, fz1), "#C9D1DA");
  for (let z = fz0; z <= fz1; z += 1000) line(S(fx0, 0, z), S(fx1, 0, z), "#C9D1DA");
  ctx.globalAlpha = 1;

  // полосы
  const modW = r.m.size[0],
    modH = r.m.size[1];
  const key3 = (v) => Math.round(v * 100) / 100;
  const brk = new Set([0, key3(W)]);
  const modEdge = new Set(),
    cabEdge = new Set();
  for (let i = 1; i < r.mx; i++) {
    const u = key3(i * modW);
    brk.add(u);
    modEdge.add(u);
  }
  if (r.cab)
    for (let i = 1; i < r.cx; i++) {
      const u = key3(i * r.cab[0]);
      brk.add(u);
      cabEdge.add(u);
    }
  const g = wiring.grid,
    ports = wiring.ports || [],
    assign = wiring.assign;
  if (g) g.colX.forEach((x) => brk.add(key3(x * px2mm)));
  if (b.rigid) for (let k = 1; k * b.lenA < W - 0.5; k++) brk.add(key3(k * b.lenA));
  else {
    const stepU = Math.max((b.R * 3 * PI) / 180, W / 360);
    for (let u = stepU; u < W - 1; u += stepU) brk.add(key3(u));
  }
  const us = [...brk].sort((x, y) => x - y).filter((u, i, a) => i === 0 || u - a[i - 1] > 0.4);
  const stripOf = (u) => {
    let lo = 0,
      hi = us.length - 2;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (us[m] <= u) lo = m;
      else hi = m - 1;
    }
    return lo;
  };
  const modRows = [],
    cabRows = [];
  for (let j = 1; j < r.my; j++) modRows.push(j * modH);
  if (r.cab) for (let j = 1; j < r.cy; j++) cabRows.push(j * r.cab[1]);
  const modShown = modW * kx >= 4 && modH * ky >= 4;
  const light = (() => {
    const v = [-0.35, 0.55, 0.75],
      n = Math.hypot(...v);
    return v.map((x) => x / n);
  })();
  const overSet = new Set(ports.filter((p) => p.over).map((p) => p.port));
  const lighten = (hex, k) => {
    const n = parseInt(hex.slice(1), 16),
      f = (v) => Math.round(v + (255 - v) * k);
    return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
  };
  const colOf = (p, front) =>
    overSet.has(p) ? (front ? "#FF5A4F" : "#B42318") : front ? lighten(portColor(p || 1), 0.3) : portColor(p || 1);

  const strips = [];
  for (let i = 0; i < us.length - 1; i++) {
    const ua = us[i],
      ub = us[i + 1],
      um = (ua + ub) / 2;
    const M = at(um),
      seg = b.rigid ? M.seg : null;
    const A = at(ua, seg),
      Bq = at(ub, seg);
    if (!b.rigid) {
      /* у мягкого нормали в концах свои — задняя сторона гладкая */
    } else {
      A.nx = Bq.nx = M.nx;
      A.nz = Bq.nz = M.nz;
    }
    const n3 = trN(M.nx, M.nz),
      c3 = tr(M.x, H / 2, M.z);
    const front = n3[0] * -c3[0] + n3[1] * -c3[1] + n3[2] * (dist - c3[2]) > 0;
    const lam = Math.max(0, (front ? 1 : -1) * (n3[0] * light[0] + n3[1] * light[1] + n3[2] * light[2]));
    const depth = tr(M.x - (M.nx * D) / 2, H / 2, M.z - (M.nz * D) / 2)[2];
    strips.push({ i, ua, ub, A, B: Bq, front, lam, depth });
  }
  // точка на поверхности: u, высота v, отступ назад от светодиодов off (мм)
  const posU = (st, u, v, off) => {
    const t = (u - st.ua) / (st.ub - st.ua),
      A = st.A,
      Bq = st.B;
    const nx = A.nx + (Bq.nx - A.nx) * t,
      nz = A.nz + (Bq.nz - A.nz) * t;
    return S(A.x + (Bq.x - A.x) * t - nx * off, v, A.z + (Bq.z - A.z) * t - nz * off);
  };
  const pos3 = (u, v, off) => {
    const p = at(u);
    return [p.x - p.nx * off, v, p.z - p.nz * off];
  };

  // карты, кабели и подписи — отдельными элементами: рисуются после всех полос, которые они накрывают
  const extra = [];
  const depthOver = (u0, u1) => {
    let d = -Infinity;
    for (let i = stripOf(Math.max(0, u0)); i < strips.length && strips[i].ua < u1; i++)
      d = Math.max(d, strips[i].depth);
    return d + 1e-6;
  };
  const backAt = (u) => !strips[stripOf(u)].front,
    frontAt = (u) => strips[stripOf(u)].front;
  const cardsU = g
    ? g.cards.map((c) => ({
        u0: c.x * px2mm,
        u1: (c.x + c.w) * px2mm,
        vT: H - c.y * py2mm,
        vB: H - (c.y + c.h) * py2mm,
      }))
    : [];
  if (g) {
    const mres = r.m.res,
      mwMM = mres[0] * px2mm,
      mhMM = mres[1] * py2mm;
    const showJH = v3.showMapping !== false && mwMM * kx >= 26 && mhMM * ky >= 14;
    g.cards.forEach((c, i) => {
      const m = cardsU[i],
        uc = (m.u0 + m.u1) / 2;
      if (!backAt(uc)) return;
      const cw = Math.min(150, (m.u1 - m.u0) * 0.5);
      const cardD = depthOver(uc - cw / 2, uc + cw / 2);
      extra.push({ d: cardD, f: () => drawCard(i) });
      if (!showJH) return;
      // подписи разъёмов JH на каждом модуле блока карты (как у плоского экрана)
      const mw = Math.round(c.w / mres[0]),
        mh = Math.round(c.h / mres[1]);
      for (let sx = 0; sx < mw; sx++)
        for (let sy = 0; sy < mh; sy++) {
          const lab = getExactHubLabel(g.model, wiring.modeUsed, mw, mh, sx, sy);
          if (!lab) continue;
          const u = (c.x + (sx + 0.5) * mres[0]) * px2mm,
            v = H - (c.y + (sy + 0.5) * mres[1]) * py2mm;
          if (!backAt(u)) continue;
          const L = { u, v, lab };
          extra.push({ d: Math.max(cardD, depthOver(u - mwMM / 2, u + mwMM / 2)) + 5, f: () => drawJH(L) }); // поверх кабелей
        }
    });
    for (const p of ports) {
      const col = colOf(p.port, false);
      for (let k = 0; k + 1 < p.chain.length; k++) {
        const a = cardsU[p.chain[k]],
          c = cardsU[p.chain[k + 1]];
        const ua = (a.u0 + a.u1) / 2,
          va = (a.vT + a.vB) / 2,
          uc = (c.u0 + c.u1) / 2,
          vc = (c.vT + c.vB) / 2;
        const n = clamp(Math.ceil(Math.abs(uc - ua) / 80), 1, 80);
        let prev = pos3(ua, va, D + 34),
          prevU = ua;
        for (let j = 1; j <= n; j++) {
          const u = ua + ((uc - ua) * j) / n,
            v = va + ((vc - va) * j) / n,
            cur = pos3(u, v, D + 34);
          const um = (prevU + u) / 2;
          if (backAt(um)) {
            const seg = { a: prev, b: cur, col, over: p.over };
            extra.push({ d: depthOver(Math.min(prevU, u), Math.max(prevU, u)), f: () => drawCable(seg) });
          }
          prev = cur;
          prevU = u;
        }
      }
      if (p.chain.length) {
        const f = cardsU[p.chain[0]],
          uf = (f.u0 + f.u1) / 2,
          vf = (f.vT + f.vB) / 2;
        if (backAt(uf)) {
          const cl = { port: p.port, col, uf, vf, over: p.over };
          extra.push({ d: depthOver(uf - 40 / kx, uf + 40 / kx), f: () => drawCtrlLine(cl) });
        }
      }
      // метка порта спереди: в центре ровного прямоугольника, у неровного — на карте ближе к середине
      let lu, lv;
      if (p.sum === p.area) {
        lu = ((p.x0 + p.x1) / 2) * px2mm;
        lv = H - ((p.y0 + p.y1) / 2) * py2mm;
      } else {
        const cxp = p.idx.reduce((a, i) => a + (cardsU[i].u0 + cardsU[i].u1) / 2, 0) / p.idx.length,
          cyp = p.idx.reduce((a, i) => a + (cardsU[i].vT + cardsU[i].vB) / 2, 0) / p.idx.length;
        const near = p.idx.reduce((bi, i) => {
          const m = cardsU[i],
            d = ((m.u0 + m.u1) / 2 - cxp) ** 2 + ((m.vT + m.vB) / 2 - cyp) ** 2;
          return !bi || d < bi.d ? { i, d } : bi;
        }, null);
        const m = cardsU[near.i];
        lu = (m.u0 + m.u1) / 2;
        lv = (m.vT + m.vB) / 2;
      }
      const big = (p.x1 - p.x0) * px2mm * kx >= 34 && (p.y1 - p.y0) * py2mm * ky >= 20;
      if (v3.showMapping !== false && ports.length <= 24 && big && frontAt(lu)) {
        const l = { port: p.port, u: lu, v: lv };
        extra.push({
          d: depthOver(lu - 20 / kx, lu + 20 / kx),
          f: () => badge(S(...pos3(l.u, l.v, 0)), "П" + l.port, overSet.has(l.port) ? "#B42318" : portColor(l.port), 0),
        });
      }
    }
  }
  // контуры кабинетов (без кабинета — зон карт); мелкие — обводим порты целиком
  const minW = g ? Math.min(...g.colW) * px2mm * kx : 0,
    minH = g ? Math.min(...g.rowH) * py2mm * ky : 0;
  const outlinePorts = minW < 7 || minH < 7;
  const small = !outlinePorts && Math.min(minW, minH) < 22;
  const rects = !g
    ? []
    : outlinePorts
      ? ports.map((p) => ({
          port: p.port,
          u0: p.x0 * px2mm,
          u1: p.x1 * px2mm,
          vT: H - p.y0 * py2mm,
          vB: H - p.y1 * py2mm,
        }))
      : g.cards.map((c, i) => Object.assign({ port: assign[i] }, cardsU[i]));
  rects.forEach((q) => {
    const ix = Math.min(2 / kx, (q.u1 - q.u0) * 0.12),
      iy = Math.min(2 / ky, (q.vT - q.vB) * 0.12);
    q.a = q.u0 + ix;
    q.b = q.u1 - ix;
    q.t = q.vT - iy;
    q.d = q.vB + iy;
  });
  const portRects = small
    ? ports.map((p) => ({ u0: p.x0 * px2mm, u1: p.x1 * px2mm, vT: H - p.y0 * py2mm, vB: H - p.y1 * py2mm }))
    : [];

  function outline(st, q, off, col, lw, glow, dash) {
    if (q.b <= st.ua || q.a >= st.ub) return;
    const sa = Math.max(st.ua, q.a),
      sb = Math.min(st.ub, q.b);
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.setLineDash(dash ? [6, 4] : []);
    if (glow) {
      ctx.shadowColor = col;
      ctx.shadowBlur = glow;
    }
    ctx.beginPath();
    let p0 = posU(st, sa, q.t, off),
      p1 = posU(st, sb, q.t, off);
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p1[0], p1[1]);
    p0 = posU(st, sa, q.d, off);
    p1 = posU(st, sb, q.d, off);
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p1[0], p1[1]);
    if (q.a >= st.ua && q.a < st.ub) {
      p0 = posU(st, q.a, q.d, off);
      p1 = posU(st, q.a, q.t, off);
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
    }
    if (q.b > st.ua && q.b <= st.ub) {
      p0 = posU(st, q.b, q.d, off);
      p1 = posU(st, q.b, q.t, off);
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.setLineDash([]);
  }
  const badge = (pt, label, col, dy) => {
    ctx.font = "600 11px IBM Plex Sans, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    const tw = ctx.measureText(label).width + 10;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.roundRect
      ? ctx.roundRect(pt[0] - tw / 2, pt[1] - 8 + dy, tw, 16, 8)
      : ctx.rect(pt[0] - tw / 2, pt[1] - 8 + dy, tw, 16);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.fillText(label, pt[0], pt[1] + 4 + dy);
  };

  function drawStrip(st) {
    const { ua, ub, A, B: Bq } = st;
    const F = (p, y) => S(p.x, y, p.z),
      K = (p, y) => S(p.x - p.nx * D, y, p.z - p.nz * D);
    // торцы и верх «толщины»
    if (!closed && st.i === 0) poly([F(A, 0), F(A, H), K(A, H), K(A, 0)], "#3A4450");
    if (!closed && st.i === strips.length - 1) poly([F(Bq, 0), F(Bq, H), K(Bq, H), K(Bq, 0)], "#3A4450");
    poly([F(A, H), F(Bq, H), K(Bq, H), K(A, H)], "#4B5663", "#4B5663", 0.6);
    if (st.front) {
      const k = 0.35 + 0.65 * st.lam;
      const c = [14 + 30 * k, 20 + 38 * k, 25 + 50 * k].map(Math.round);
      poly([F(A, 0), F(Bq, 0), F(Bq, H), F(A, H)], `rgb(${c})`, `rgb(${c})`, 0.9);
      if (typeof mediaState !== "undefined" && mediaState.mode !== "off") {
        drawQuadMedia(ctx, F(A, H), F(Bq, H), F(Bq, 0), F(A, 0), ua / W, ub / W, 0.62 + 0.38 * st.lam, 1);
      }
      if (v3.showMapping !== false) {
        if (modShown) {
          if (modEdge.has(ua)) line(F(A, 0), F(A, H), "rgba(150,180,210,0.28)", 1);
          modRows.forEach((y) => line(F(A, y), F(Bq, y), "rgba(150,180,210,0.28)", 1));
        }
        if (r.cab) {
          if (cabEdge.has(ua)) line(F(A, 0), F(A, H), "rgba(205,222,240,0.55)", 1);
          cabRows.forEach((y) => line(F(A, y), F(Bq, y), "rgba(205,222,240,0.55)", 1));
        }
        rects.forEach((q) =>
          outline(
            st,
            q,
            0,
            colOf(q.port, true),
            outlinePorts ? 2 : small ? 1.2 : 2,
            outlinePorts ? 8 : small ? 4 : 7,
            overSet.has(q.port),
          ),
        );
        portRects.forEach((q) =>
          outline(
            st,
            Object.assign({ a: q.u0, b: q.u1, t: q.vT, d: q.vB }, q),
            0,
            "rgba(255,255,255,.85)",
            1.6,
            0,
            false,
          ),
        );
      }
      poly([F(A, 0), F(Bq, 0)], null, "#3A4756", 1);
      poly([F(A, H), F(Bq, H)], null, "#3A4756", 1);
    } else {
      const k = 0.55 + 0.45 * st.lam;
      const c = [96 + 46 * k, 106 + 47 * k, 118 + 48 * k].map(Math.round);
      poly([K(A, 0), K(Bq, 0), K(Bq, H), K(A, H)], `rgb(${c})`, `rgb(${c})`, 0.6);
      if (r.cab) {
        if (cabEdge.has(ua)) line(K(A, 0), K(A, H), "rgba(60,72,86,0.75)", 1.2);
        cabRows.forEach((y) => line(K(A, y), K(Bq, y), "rgba(60,72,86,0.75)", 1.2));
      } else if (modW * kx >= 5) {
        if (modEdge.has(ua)) line(K(A, 0), K(A, H), "rgba(60,72,86,0.35)", 1);
        modRows.forEach((y) => line(K(A, y), K(Bq, y), "rgba(60,72,86,0.35)", 1));
      }
      rects.forEach((q) =>
        outline(st, q, D, colOf(q.port, false), outlinePorts ? 2 : small ? 1.2 : 2, 0, overSet.has(q.port)),
      );
      portRects.forEach((q) =>
        outline(st, Object.assign({ a: q.u0, b: q.u1, t: q.vT, d: q.vB }, q), D, "rgba(22,32,43,.85)", 1.6, 0, false),
      );
      poly([K(A, 0), K(Bq, 0)], null, "#3A4756", 1);
      poly([K(A, H), K(Bq, H)], null, "#3A4756", 1);
    }
  }
  function drawCard(i) {
    const m = cardsU[i],
      p = assign[i],
      col = overSet.has(p) ? "#B42318" : portColor(p);
    const uc = (m.u0 + m.u1) / 2,
      vc = (m.vT + m.vB) / 2;
    const cw = Math.min(150, (m.u1 - m.u0) * 0.5),
      ch = Math.min(100, (m.vT - m.vB) * 0.5);
    const q = [
      [uc - cw / 2, vc - ch / 2],
      [uc + cw / 2, vc - ch / 2],
      [uc + cw / 2, vc + ch / 2],
      [uc - cw / 2, vc + ch / 2],
    ].map(([u, v]) => S(...pos3(clamp(u, m.u0 + 1, m.u1 - 1), v, D + 18)));
    if (Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) < 2.5) {
      const cc = S(...pos3(uc, vc, D + 18));
      ctx.fillStyle = col;
      ctx.fillRect(cc[0] - 1.5, cc[1] - 1.5, 3, 3);
      return;
    }
    poly(q, portColor(p), overSet.has(p) ? "#B42318" : "rgba(10,16,24,.7)", overSet.has(p) ? 2.4 : 1.6);
  }
  function drawJH(L) {
    jhBadge(ctx, S(...pos3(L.u, L.v, D + 20)), L.lab);
  }
  function drawCable(c) {
    const a = S(...c.a),
      e = S(...c.b);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(e[0], e[1]);
    ctx.strokeStyle = c.over ? "#B42318" : c.col;
    ctx.lineWidth = c.over ? 3 : 2.4;
    ctx.setLineDash(c.over ? [6, 4] : []);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineCap = "butt";
    flowStroke(ctx);
  }
  function drawCtrlLine(c) {
    const card = pos3(c.uf, c.vf, D + 34),
      floor = pos3(c.uf, 0, D + 60);
    const a = S(ctrl.x + ((c.port % 6) - 3) * 40, 90, ctrl.z + (ringConvex ? 0 : 160)),
      m1 = S(...floor),
      e = S(...card);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(m1[0], m1[1]);
    ctx.lineTo(e[0], e[1]);
    ctx.strokeStyle = c.over ? "#B42318" : c.col;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.globalAlpha = 1;
    flowStroke(ctx);
    if (ports.length <= 24) badge(e, "П" + c.port, c.over ? "#B42318" : portColor(c.port), -14);
  }
  function drawController() {
    const z0 = ctrl.z,
      x0 = ctrl.x - 240,
      x1 = ctrl.x + 240,
      y1 = 90,
      za = z0 - 160,
      zb = z0 + 160;
    const V = (x, y, z) => ({ s: S(x, y, z), d: tr(x, y, z)[2] });
    const faces = [
      [
        [x0, y1, za],
        [x1, y1, za],
        [x1, y1, zb],
        [x0, y1, zb],
      ],
      [
        [x0, 0, zb],
        [x1, 0, zb],
        [x1, y1, zb],
        [x0, y1, zb],
      ],
      [
        [x0, 0, za],
        [x1, 0, za],
        [x1, y1, za],
        [x0, y1, za],
      ],
      [
        [x0, 0, za],
        [x0, 0, zb],
        [x0, y1, zb],
        [x0, y1, za],
      ],
      [
        [x1, 0, za],
        [x1, 0, zb],
        [x1, y1, zb],
        [x1, y1, za],
      ],
    ].map((f, k) => {
      const v = f.map(([x, y, z]) => V(x, y, z));
      return { pts: v.map((q) => q.s), d: v.reduce((a, q) => a + q.d, 0) / 4, k };
    });
    faces.sort((a, c) => a.d - c.d);
    const shade = ["#4B5868", "#2E3946", "#2E3946", "#25303B", "#25303B"];
    faces.forEach((f) => poly(f.pts, shade[f.k], "rgba(0,0,0,.25)", 1));
    const t = S(ctrl.x, 260, z0);
    ctx.fillStyle = "#16202B";
    ctx.font = "600 11px IBM Plex Sans, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("контроллер", t[0], t[1]);
  }
  function drawPerson() {
    const foot = S(personX, 0, zmax),
      head = S(personX, 1750, zmax);
    const ph = Math.hypot(head[0] - foot[0], head[1] - foot[1]);
    if (ph <= 8) return;
    const U = (x, y) => [foot[0] + x * ph, foot[1] - y * ph];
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
  const items = strips.map((st) => ({ d: st.depth, f: () => drawStrip(st) })).concat(extra);
  items.push({ d: tr(ctrl.x, 45, ctrl.z)[2], f: drawController });
  items.push({ d: tr(personX, 875, zmax)[2], f: drawPerson });
  items.sort((a, c) => a.d - c.d).forEach((it) => it.f());

  const what = r.cab ? "кабинетов" : "зон приёмных карт";
  const shapeTxt = b.ring
    ? `Колонна Ø ${nf(b.Dref, 0)} мм${b.gap > 0 ? ", разрыв " + nf(b.gap, 0) + " мм" : ""}`
    : `Дуга ${nf((b.theta * 180) / PI, 1)}°, R ${nf(b.R, 0)} мм`;
  $("v3hint").textContent =
    shapeTxt +
    ". " +
    (v3.view === "back"
      ? `Сзади: приёмные карты, кабели и контуры ${what} по портам` +
        (overSet.size ? ", перегруженный порт — красный пунктир" : "")
      : v3.showMapping === false
        ? "Чистый вид экрана (сетка и порты скрыты)"
        : `Спереди: контуры ${what} цветом порта` +
          (overSet.size ? ", красный — перегруженный порт" : "") +
          (outlinePorts ? " (мелкие — обведены порты целиком)" : "")) +
    ". ЛКМ — вращение, ПКМ — перемещение, колесо/щипок — масштаб. Человек — 1,75 м.";
  ctx.fillStyle = "#5B6776";
  ctx.font = "500 12px IBM Plex Sans, Segoe UI, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(`${fmt(r.W)} × ${fmt(r.H)} мм ${b.ring ? "по кругу" : "по дуге"}`, 12, h - 12);
}
