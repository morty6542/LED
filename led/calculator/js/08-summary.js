// Итог для клиента
// Часть калькулятора LED-экранов. Файлы подключаются по порядку номеров и работают в общей области видимости.

// =====================================================================
//  Итог для клиента — текст для переписки, кнопка «Скопировать»
// =====================================================================
function summaryText(r) {
  const L = [],
    b = BD;
  const curved = b && !b.error && !b.flat;
  L.push(
    `Экран: ${fmt(r.W)} × ${fmt(r.H)} мм` +
      (curved ? (b.ring ? " (ширина — длина по кругу)" : " (ширина — по дуге)") : ""),
  );
  L.push(
    `Модули: ${r.modName}${r.rotated ? " (вертикально 90°)" : ""}, ${r.m.size[0]}×${r.m.size[1]} мм, ${r.m.res[0]}×${r.m.res[1]} px — ${fmt(r.mx)} × ${fmt(r.my)} = ${fmt(r.modules)} шт.`,
  );
  if (r.cab) L.push(`Кабинеты: ${r.cabName} — ${fmt(r.cx)} × ${fmt(r.cy)} = ${fmt(r.cabinets)} шт.`);
  L.push(
    `Разрешение: ${fmt(r.RX)} × ${fmt(r.RY)} px (${fmtMillions(r.pixels)} px), площадь ${fmtDec((r.W * r.H) / 1e6)} м², соотношение ${aspectRatio(r.W, r.H)}`,
  );
  if (!b)
    L.push(
      "Форма: плоский экран" +
        (bstate.kind !== "std"
          ? " (" +
            KIND_NAME[bstate.kind] +
            (bstate.kind === "lock" ? ", замки до " + (bstate.lock === "cab15" ? 15 : 10) + "°" : "") +
            ")"
          : ""),
    );
  else if (b.error) L.push(`Форма: ${b.ring ? "колонна" : "дуга"} — ${b.error}`);
  else if (b.ring) {
    L.push(
      `Форма: ${b.dir === "convex" ? "колонна, светодиоды наружу" : "круглый зал, светодиоды внутрь"}, Ø ${mmT(b.Dref, 1)} ${bstate.ringRef === "core" ? "по колонне" : b.rigid ? "по углам кабинетов" : "по экрану"}, высота ${fmt(r.H)} мм`,
    );
    if (b.rigid)
      L.push(
        `Кабинеты: ${b.e.short}; ${degT(b.alpha)} в замках, ${b.closes ? nMod(b.nUse) + " по кругу — круг замыкается" : "круг не замыкается" + (b.gap > 0 ? ", разрыв " + mmT(b.gap) : "")}; по граням Ø ${mmT(2 * b.Rface, 1)}`,
      );
    else
      L.push(
        `Изгиб: ${elemName(b.e)}; R ${mmT(b.R)} (минимум ${mmT(b.Rmin, 1)}), ${degT(b.degPerMod)} на ${UW[0]} из ${degT(b.degMax)}; по кругу ${nMod(b.nUse)}`,
      );
  } else {
    L.push(
      `Форма: дуга, ${DIR_TXT[b.dir]}; ` +
        (b.flat
          ? "изгиба нет"
          : `угол ${degT((b.theta * 180) / PI)}, радиус ${mmT(b.R)}, хорда ${mmT(b.chord, 0)}, прогиб ${mmT(b.depth, 0)}`),
    );
    L.push(
      b.rigid
        ? `Кабинеты: ${b.e.short}; ${degT(b.alpha)} в замках, радиус до середины кабинета ${mmT(b.Rface)}`
        : `Изгиб: ${elemName(b.e)}; минимум R ${mmT(b.Rmin, 1)}, ${degT(b.degPerMod)} на ${UW[0]} из ${degT(b.degMax)}`,
    );
  }
  if (b && !b.error) L.push(`Проверка изгиба: ${VERDICT[b.status].toLowerCase()}`);
  const g = wiring.grid,
    ports = wiring.ports || [];
  if (g) {
    const modeTxt = g.blk.cab
      ? "1 карта на кабинет"
      : `режим ${modeOf(wiring.modeUsed).name}, карта ${shapeText(g)} модулей`;
    L.push(
      `Приёмные карты: ${g.model} — ${fmt(g.cards.length)} шт. (${modeTxt})` +
        (g.blk.pxOk ? "" : " — больше предела карты по пикселям!"),
    );
    const maxLoad = ports.reduce((m, p) => Math.max(m, p.load), 0);
    L.push(
      `Порты RJ45: ${fmt(ports.length)} (${wiring.bits} бит${wiring.safe ? `, запас ${Math.round(RESERVE * 100)} %` : ""}), максимальная загрузка ${Math.round(maxLoad * 100)} %` +
        (ports.some((p) => p.near) ? " — без запаса, рекомендуем разложить с запасом" : "") +
        (ports.some((p) => p.over) ? " — есть перегруз!" : "") +
        (wiring.manual ? " (раскладка исправлена вручную)" : ""),
    );
  }
  if (g) {
    const shapes = new Set();
    g.cards.forEach((c) => {
      const mw = Math.round(c.w / r.m.res[0]),
        mh = Math.round(c.h / r.m.res[1]);
      if (wiring.hubMap[hubKey(g.model, modeWidthFor(wiring.modeUsed, mw), mw, mh)]) shapes.add(`${mw}×${mh}`);
    });
    if (shapes.size)
      L.push(`Разъёмы JH: порядок изменён вручную (блоки ${[...shapes].join(", ")} модулей) — проверьте конфиг RCFG`);
  }
  L.push(`Входной сигнал: ${signalText(r.pixels)}`);
  const ok = [...document.querySelectorAll("#listAsync li.ok .name, #listSync li.ok .name")].map(
    (e) => e.firstChild.nodeValue,
  );
  L.push(`Подходят контроллеры: ${ok.length ? ok.join(", ") : "нет подходящих в списке"}`);
  if (b && !b.error) {
    const bad = b.checks.filter((c) => c.s === "warn" || c.s === "crit");
    if (bad.length) {
      L.push("");
      bad.forEach((c) => L.push((c.s === "crit" ? "✗ " : "! ") + c.title + " — " + c.text.replace(/:$/, ".")));
    }
  }
  return L.join("\n");
}
function renderSummary(r) {
  const pre = $("sumText");
  $("sumEmpty").hidden = !!r;
  pre.hidden = !r;
  $("copyBtn").disabled = !r;
  if ($("shareBtn")) $("shareBtn").disabled = !r;
  if ($("printBtn")) $("printBtn").disabled = !r;
  $("copyFallback").hidden = true;
  pre.textContent = r ? summaryText(r) : "";
}
function toast(t) {
  const el = $("toast");
  el.textContent = t;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => {
    el.hidden = true;
  }, 2200);
}
$("copyBtn").addEventListener("click", () => {
  if (!lastResult) return;
  const text = summaryText(lastResult),
    fb = $("copyFallback");
  const fallback = () => {
    fb.value = text;
    fb.hidden = false;
    fb.focus();
    fb.select();
    toast("Не удалось скопировать — текст выделен, нажмите Ctrl+C");
  };
  try {
    navigator.clipboard.writeText(text).then(() => {
      fb.hidden = true;
      toast("Итог скопирован");
    }, fallback);
  } catch (e) {
    fallback();
  }
});
