/* =========================================================================
   ELECTRIC BORDER (estilo React Bits — versão Canvas 2D leve)
   -------------------------------------------------------------------------
   Aplica uma borda elétrica orgânica animada APENAS nos cards marcados com
   [data-electric-card] (PERFIL DO SISTEMA e PRÓXIMAS DATAS).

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
function samplePerimeter(w, h, cut) {
  const verts = buildPolygon(w, h, cut);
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

/** Ruído orgânico suave em 3 oitavas (leve, determinístico e periódico em t ∈ [0,1]). */
function electricNoise(t, time, seed, amp, surgeAmp) {
  const a = t * Math.PI * 2;
  const n1 = Math.sin(a * 7 + time * 2.9 + seed) * 0.52;
  const n2 = Math.sin(a * 17 - time * 4.3 + seed * 1.7 + Math.sin(a * 3 + time)) * 0.31;
  const n3 = Math.sin(a * 31 + time * 6.7 - seed * 2.3) * 0.17;
  // "Pulso" viajante sutil para lembrar um arco elétrico percorrendo a borda
  const p = Math.sin(a * 1 - time * 0.85 + seed * 0.6) * 0.5 + 0.5;
  const surge = Math.pow(p, 16) * surgeAmp;
  const wave = Math.sin(a * 11 - time * 3.1 + seed) * 0.5 + 0.5;
  return (n1 + n2 + n3) * amp + surge * (0.45 + 0.55 * wave);
}

/** Lê as cores da borda elétrica direto do CSS (acompanha tema escuro/claro). */
function readPalette(el) {
  const cs = getComputedStyle(el);
  return {
    core: cs.getPropertyValue('--eb-core').trim() || '#00ff41',
    arc: cs.getPropertyValue('--eb-arc').trim() || '#5DD62C',
    glow: cs.getPropertyValue('--eb-glow').trim() || 'rgba(0, 255, 65, 0.55)',
    aura: cs.getPropertyValue('--eb-aura').trim() || 'rgba(0, 255, 65, 0.2)',
    blur: parseFloat(cs.getPropertyValue('--eb-blur')) || 10,
    coreAlpha: parseFloat(cs.getPropertyValue('--eb-core-alpha')) || 0.95,
    arcAlpha: parseFloat(cs.getPropertyValue('--eb-arc-alpha')) || 0.62,
  };
}

function traceStrand(ctx, points, time, seed, amp, surgeAmp) {
  ctx.beginPath();
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i];
    const d = electricNoise(p.t, time, seed, amp, surgeAmp);
    const x = p.x + p.nx * d;
    const y = p.y + p.ny * d;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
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
      seed: index * 3.7 + 1.1,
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

    const cut = parseFloat(getComputedStyle(item.card).getPropertyValue('--cut')) || 18;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.ceil(w + PAD * 2);
    const ch = Math.ceil(h + PAD * 2);

    item.width = cw;
    item.height = ch;
    item.canvas.width = Math.round(cw * dpr);
    item.canvas.height = Math.round(ch * dpr);
    item.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    item.points = samplePerimeter(w, h, cut);
  }

  function drawItem(item, time, isStatic = false) {
    const { ctx, points, palette } = item;
    if (!ctx || !points.length) return;

    ctx.clearRect(0, 0, item.width, item.height);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    if (isStatic) {
      // Modo movimento reduzido: moldura neon limpa e estática
      ctx.save();
      ctx.shadowColor = palette.glow;
      ctx.shadowBlur = palette.blur * 0.7;
      ctx.strokeStyle = palette.core;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 1.6;
      traceStrand(ctx, points, 0, 0, 0, 0);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // 1. Aura difusa externa (campo energético suave)
    ctx.save();
    ctx.strokeStyle = palette.aura;
    ctx.lineWidth = 6.5;
    traceStrand(ctx, points, time, item.seed, 2.0, 4.2);
    ctx.stroke();
    ctx.restore();

    // 2. Filamento secundário (arco fino que se separa levemente do núcleo)
    ctx.save();
    ctx.strokeStyle = palette.arc;
    ctx.globalAlpha = palette.arcAlpha;
    ctx.lineWidth = 1.05;
    traceStrand(ctx, points, time * 1.18 + 2.4, item.seed + 5.1, 3.3, 6.2);
    ctx.stroke();
    ctx.restore();

    // 3. Núcleo elétrico principal (1.6px, nítido e refinado)
    ctx.save();
    ctx.shadowColor = palette.glow;
    ctx.shadowBlur = palette.blur;
    ctx.strokeStyle = palette.core;
    ctx.globalAlpha = palette.coreAlpha;
    ctx.lineWidth = 1.6;
    traceStrand(ctx, points, time, item.seed, 2.0, 4.2);
    ctx.stroke();
    ctx.restore();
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
