/* =========================================================================
   ELECTRIC BORDER (estilo React Bits — versão Canvas 2D leve)
   -------------------------------------------------------------------------
   Aplica uma borda elétrica orgânica animada APENAS nos cards marcados com
   [data-electric-card] (PERFIL DO SISTEMA, PRÓXIMAS DATAS e o player do
   LANÇAMENTO).

   Três fios de corrente que tremem, se separam e se juntam, e ficam mais
   fortes perto do cursor. O efeito e as cores (--eb-* no CSS) são os mesmos
   em todos os cards; só o contorno muda: arredondado quando o card tem
   border-radius, chanfrado (--cut) quando não tem.

   Por que Canvas 2D em wrapper externo em vez de filter:url(#feTurbulence)
   direto no card:
   - Não distorce o texto nem o glassmorphism internos;
   - Não é cortado pelo clip-path chanfrado do card;
   - Roda com fluidez e sem artefatos no Safari (macOS e iOS), Chrome e Firefox.

   Performance e acessibilidade:
   - Pausa automaticamente fora da tela (IntersectionObserver) e em aba oculta;
   - Respeita prefers-reduced-motion e o botão "Pausar animações" do site;
   - Troca de cores instantaneamente entre modo escuro e claro via CSS vars.
   ========================================================================= */

const PAD = 22;           // margem externa para as ondas elétricas e o glow
const STEP = 4;           // distância entre pontos ao longo do perímetro (px)
const FRAME_MS = 1000 / 36; // ~36 fps: visual elétrico fluido com baixo consumo

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/** Vértices do retângulo de cantos arredondados (cada canto vira 10 segmentos). */
function buildRounded(w, h, radius) {
  const r = clamp(radius, 0, Math.min(w, h) / 2);
  const corners = [   // centro de cada canto e ângulo inicial, em sentido horário
    [w - r, r, -Math.PI / 2],
    [w - r, h - r, 0],
    [r, h - r, Math.PI / 2],
    [r, r, Math.PI],
  ];
  return corners.flatMap(([cx, cy, start]) => Array.from({ length: 11 }, (_, i) => {
    const a = start + (i / 10) * (Math.PI / 2);
    return [PAD + cx + Math.cos(a) * r, PAD + cy + Math.sin(a) * r];
  }));
}

/** Cria a lista de vértices do polígono chanfrado (igual ao clip-path do card). */
function buildPolygon(w, h, cut) {
  const c = clamp(cut, 0, Math.min(w, h) * 0.45);
  return [
    [PAD + c, PAD],
    [PAD + w, PAD],
    [PAD + w, PAD + h - c],
    [PAD + w - c, PAD + h],
    [PAD, PAD + h],
    [PAD, PAD + c],
  ];
}

/**
 * Amostra pontos uniformemente ao longo do perímetro fechado do card,
 * calculando a normal externa suavizada para que os arcos façam curva limpa
 * nos cantos chanfrados.
 */
function samplePerimeter(verts) {
  const edges = [];
  let total = 0;

  for (let i = 0; i < verts.length; i += 1) {
    const [x1, y1] = verts[i];
    const [x2, y2] = verts[(i + 1) % verts.length];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 0.01) continue;
    // Polígono no sentido horário (em coordenadas de tela Y+ para baixo):
    // normal externa = (dy / len, -dx / len)
    edges.push({ x1, y1, dx, dy, len, nx: dy / len, ny: -dx / len, start: total });
    total += len;
  }

  const count = Math.max(48, Math.round(total / STEP));
  const points = new Array(count);

  let ei = 0;
  for (let i = 0; i < count; i += 1) {
    const dist = (i / count) * total;
    while (ei < edges.length - 1 && dist > edges[ei].start + edges[ei].len) ei += 1;
    const e = edges[ei];
    const u = clamp((dist - e.start) / e.len, 0, 1);
    points[i] = {
      x: e.x1 + e.dx * u,
      y: e.y1 + e.dy * u,
      nx: e.nx,
      ny: e.ny,
      t: i / count,
    };
  }

  // Suaviza normais perto dos vértices para evitar quinas pontudas nos raios
  const smoothed = new Array(count);
  for (let i = 0; i < count; i += 1) {
    let nx = 0;
    let ny = 0;
    for (let k = -2; k <= 2; k += 1) {
      const p = points[(i + k + count) % count];
      nx += p.nx;
      ny += p.ny;
    }
    const len = Math.hypot(nx, ny) || 1;
    smoothed[i] = {
      x: points[i].x,
      y: points[i].y,
      nx: nx / len,
      ny: ny / len,
      t: points[i].t,
    };
  }

  return smoothed;
}

/* ---------- Corrente elétrica ---------- */
// Tabela fixa de valores aleatórios (-1 a 1): bem mais barata que Math.random
const TABLE = Float32Array.from({ length: 4096 }, (_, i) => {
  const s = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
});

/** Ruído em linha quebrada: `cells` divisões ao redor da borda (fecha sem emenda). */
function jag(t, time, cells, seed) {
  const x = t * cells;
  const i = Math.floor(x) % cells;
  const fx = x - Math.floor(x);
  const k = Math.floor(time);
  const ft = time - k;
  const at = (cell, step) => TABLE[(cell * 73 + step * 179 + seed) & 4095];
  const j = (i + 1) % cells;
  const now = at(i, k) + (at(j, k) - at(i, k)) * fx;
  const next = at(i, k + 1) + (at(j, k + 1) - at(i, k + 1)) * fx;
  return now + (next - now) * ft;
}

/** Desenha um fio: trechos largos dão o caminho, trechos curtos dão o tremido. */
function traceCrackle(ctx, item, time, strand) {
  const { points, cells, cursor } = item;
  const seed = item.seed + strand * 911 + 7;
  ctx.beginPath();
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i];
    // onde a corrente está mais forte: anda devagar pela borda
    const power = 0.55 + 0.45 * jag(p.t, time * 0.6, Math.max(4, cells >> 2), item.seed + 301);
    let d = jag(p.t, time * 1.6, cells, seed) * (1.4 + strand * 1.5) * power
      + jag(p.t, time * 4, cells * 3, seed + 53) * 1.5
      + jag(p.t, time * 8, cells * 8, seed + 97) * 0.8;
    if (cursor.force > 0.01) {
      const dist2 = (p.x - cursor.x) ** 2 + (p.y - cursor.y) ** 2;
      d *= 1 + 2.4 * cursor.force * Math.exp(-dist2 / 9000);
    }
    d = clamp(d, -8, 14);   // não invade o player nem sai do canvas
    const x = p.x + p.nx * d;
    const y = p.y + p.ny * d;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawCrackle(item, time) {
  const { ctx, palette, cursor } = item;
  cursor.force *= 0.94;   // sem movimento do cursor, a força extra se desfaz
  const flicker = 0.92 + 0.08 * jag(0, time * 5, 4, 640);   // oscilação leve, sem piscar

  // 1. Halo: brilho desfocado em volta do fio principal. Não usar traços largos
  //    translúcidos aqui: onde o fio dobra, a emenda deles é pintada duas vezes
  //    em alguns navegadores e aparece como uma "bolinha".
  ctx.save();
  ctx.shadowColor = palette.glow;
  ctx.shadowBlur = palette.blur * 1.3 * item.dpr;   // shadowBlur ignora a escala da tela
  ctx.strokeStyle = palette.core;
  ctx.lineWidth = 2;
  traceCrackle(ctx, item, time, 0);
  ctx.stroke();
  ctx.stroke();   // duas vezes: soma o brilho
  ctx.restore();
  // 2. Dois fios finos que se afastam do principal
  ctx.strokeStyle = palette.arc;
  ctx.globalAlpha = palette.arcAlpha * flicker;
  ctx.lineWidth = 1;
  for (const strand of [2, 1]) {
    traceCrackle(ctx, item, time, strand);
    ctx.stroke();
  }
  // 3. Fio principal, claro e com brilho
  ctx.save();
  ctx.shadowColor = palette.glow;
  ctx.shadowBlur = palette.blur;
  ctx.strokeStyle = palette.core;
  ctx.globalAlpha = palette.coreAlpha * flicker;
  ctx.lineWidth = 1.7;
  traceCrackle(ctx, item, time, 0);
  ctx.stroke();
  ctx.restore();
  // 4. Perto do cursor, o fio principal engrossa e brilha mais
  if (cursor.force > 0.05) {
    const spot = ctx.createRadialGradient(cursor.x, cursor.y, 0, cursor.x, cursor.y, 170);
    spot.addColorStop(0, palette.core);
    // mesma cor com opacidade 0 (--eb-core em #RRGGBB): 'transparent' é preto e
    // escureceria o meio do degradê
    spot.addColorStop(1, `${palette.core}00`);
    ctx.save();
    ctx.shadowColor = palette.glow;
    ctx.shadowBlur = palette.blur * 1.6;
    ctx.strokeStyle = spot;
    ctx.globalAlpha = cursor.force;
    ctx.lineWidth = 3.4;
    traceCrackle(ctx, item, time, 0);
    ctx.stroke();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

/** Lê as cores da borda elétrica direto do CSS (acompanha tema escuro/claro). */
function readPalette(el) {
  const cs = getComputedStyle(el);
  return {
    core: cs.getPropertyValue('--eb-core').trim() || '#00ff41',
    arc: cs.getPropertyValue('--eb-arc').trim() || '#5DD62C',
    glow: cs.getPropertyValue('--eb-glow').trim() || 'rgba(0, 255, 65, 0.55)',
    blur: parseFloat(cs.getPropertyValue('--eb-blur')) || 10,
    coreAlpha: parseFloat(cs.getPropertyValue('--eb-core-alpha')) || 0.95,
    arcAlpha: parseFloat(cs.getPropertyValue('--eb-arc-alpha')) || 0.62,
  };
}

/** Contorno reto do card, sem ondas (movimento reduzido ou pausado). */
function traceOutline(ctx, points) {
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
}

export function createElectricBorders(hosts) {
  const list = [...(hosts || [])].filter(Boolean);
  if (!list.length) {
    return { enable() {}, disable() {} };
  }

  let enabled = false;
  let rafId = 0;
  let lastDraw = 0;

  const items = list.map((host, index) => {
    const card = host.querySelector('.project-readout, .live-upcoming') || host.firstElementChild;
    const canvas = document.createElement('canvas');
    canvas.className = 'electric-card__canvas';
    canvas.setAttribute('aria-hidden', 'true');
    host.append(canvas);
    host.classList.add('has-electric');

    const ctx = canvas.getContext('2d');
    return {
      host,
      card,
      canvas,
      ctx,
      seed: index * 617,   // cada card treme em um ritmo próprio
      cells: 8,
      cursor: { x: 0, y: 0, force: 0 },
      points: [],
      width: 0,
      height: 0,
      visible: false,
      palette: readPalette(host),
    };
  });

  function refreshPalettes() {
    for (const item of items) item.palette = readPalette(item.host);
  }

  function resizeItem(item) {
    if (!item.card || !item.ctx) return;
    const rect = item.card.getBoundingClientRect();
    const w = Math.max(0, rect.width);
    const h = Math.max(0, rect.height);
    if (!w || !h) return;

    const cs = getComputedStyle(item.card);
    const cut = parseFloat(cs.getPropertyValue('--cut')) || 18;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.ceil(w + PAD * 2);
    const ch = Math.ceil(h + PAD * 2);

    item.dpr = dpr;
    item.width = cw;
    item.height = ch;
    item.canvas.width = Math.round(cw * dpr);
    item.canvas.height = Math.round(ch * dpr);
    item.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const radius = parseFloat(cs.borderTopLeftRadius) || 0;
    item.points = samplePerimeter(radius ? buildRounded(w, h, radius) : buildPolygon(w, h, cut));
    item.cells = Math.max(8, Math.round((w + h) / 35));   // um trecho a cada ~70 px
  }

  function drawItem(item, time, isStatic = false) {
    const { ctx, points, palette } = item;
    if (!ctx || !points.length) return;

    ctx.clearRect(0, 0, item.width, item.height);
    ctx.lineJoin = 'bevel';   // emendas retas: as redondas viram bolinhas no traço
    ctx.lineCap = 'butt';

    if (isStatic) {
      // Modo movimento reduzido: moldura neon limpa e estática
      ctx.save();
      ctx.shadowColor = palette.glow;
      ctx.shadowBlur = palette.blur * 0.7;
      ctx.strokeStyle = palette.core;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 1.6;
      traceOutline(ctx, points);
      ctx.stroke();
      ctx.restore();
      return;
    }

    drawCrackle(item, time);
  }

  function renderStaticAll() {
    refreshPalettes();
    for (const item of items) {
      if (!item.points.length) resizeItem(item);
      drawItem(item, 0, true);
    }
  }

  function tick(now) {
    if (!enabled || document.hidden) {
      rafId = 0;
      return;
    }
    const anyVisible = items.some((it) => it.visible);
    if (!anyVisible) {
      rafId = 0;
      return;
    }
    if (now - lastDraw >= FRAME_MS) {
      lastDraw = now;
      const t = now * 0.001;
      for (const item of items) {
        if (item.visible) drawItem(item, t, false);
      }
    }
    rafId = requestAnimationFrame(tick);
  }

  function startLoop() {
    if (enabled && !document.hidden && !rafId && items.some((it) => it.visible)) {
      lastDraw = 0;
      rafId = requestAnimationFrame(tick);
    }
  }

  // Cursor perto da borda: a corrente fica mais forte ali (só com mouse)
  if (window.matchMedia('(hover: hover)').matches) {
    window.addEventListener('pointermove', (event) => {
      if (!enabled) return;
      for (const item of items) {
        if (!item.visible) continue;
        const rect = item.canvas.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        if (x < -70 || y < -70 || x > rect.width + 70 || y > rect.height + 70) continue;
        Object.assign(item.cursor, { x, y, force: 1 });
      }
    }, { passive: true });
  }

  // Observa tamanho de cada card (desktop, tablet, mobile, troca PT/EN)
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const item = items.find((it) => it.card === entry.target);
        if (!item) continue;
        resizeItem(item);
        if (!enabled) drawItem(item, 0, true);
      }
    });
    for (const item of items) {
      if (item.card) ro.observe(item.card);
    }
  } else {
    window.addEventListener('resize', () => {
      for (const item of items) {
        resizeItem(item);
        if (!enabled) drawItem(item, 0, true);
      }
    });
  }

  // Pausa quando os cards saem da tela
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const item = items.find((it) => it.host === entry.target);
          if (item) item.visible = entry.isIntersecting;
        }
        startLoop();
      },
      { rootMargin: '120px 0px', threshold: 0 },
    );
    for (const item of items) io.observe(item.host);
  } else {
    for (const item of items) item.visible = true;
  }

  // Atualiza cores imediatamente na troca escuro/claro
  if ('MutationObserver' in window) {
    const mo = new MutationObserver(() => {
      refreshPalettes();
      if (!enabled) renderStaticAll();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    } else {
      startLoop();
    }
  });

  // Medida inicial
  for (const item of items) resizeItem(item);

  return {
    enable() {
      enabled = true;
      refreshPalettes();
      startLoop();
    },
    disable() {
      enabled = false;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      renderStaticAll();
    },
  };
}
