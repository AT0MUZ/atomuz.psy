/**
 * ATOMUZ — ponto de entrada da Hero.
 *
 * Etapa 1 · layout estático (aprovado)
 * Etapa 2 · partículas (Three.js) e sistema atômico animados (aprovado)
 * Etapa 3 · circuitos/HUD animados e textura digital no logo (aprovado)
 * Etapa 4 · interatividade, sequência de entrada e transição ENTER  ← atual
 *
 * Tudo continua funcionando em camadas:
 *  - sem JS ................ Hero completa e estática (HTML/SVG);
 *  - sem WebGL/Three.js .... partículas estáticas em Canvas 2D;
 *  - sem GSAP .............. sem sequência de entrada; ENTER vira âncora comum;
 *  - movimento reduzido .... quadro inicial fixo, idêntico à referência.
 *
 * Próxima etapa (aguardando aprovação):
 *  5 · refinamento (responsividade, acessibilidade, performance)
 */
import { AnimationLoop } from './core/loop.js';
import { prefersReducedMotion, onMotionPreferenceChange } from './core/motion.js';
import { Interaction } from './core/interaction.js';
import { completeIntro, resetFx } from './core/state.js';
import { createLogoEnergy } from './modules/logo-energy.js';
import { createLogoMatrix, createLogoReveal } from './modules/logo-matrix.js';
import { createCircuitSystem } from './modules/circuit-system.js';
import { createHudSystem } from './modules/hud-system.js';
import { createDepthLayers } from './modules/depth-layers.js';
import { createWaveField, ParticleCanvas } from './modules/particle-field.js';
import { createAtomSystem } from './modules/atom-system.js';
import { playIntro } from './modules/intro-sequence.js';
import { setupEnterTransition } from './modules/enter-transition.js';
import { createSectionReveal } from './modules/section-reveal.js';
import { createAtomDiagram } from './modules/atom-diagram.js';
import { createCodeField } from './modules/code-field.js';
import { initI18n } from './modules/i18n.js';
import { createMediaViewer } from './modules/media-viewer.js';
import { initBookingForm } from './modules/booking-form.js';
import { initTicketPicker } from './modules/ticket-picker.js';
import { initUpcoming } from './modules/upcoming.js';
import { initLazyEmbeds } from './modules/lazy-embeds.js';
import { createSectionOrbs } from './modules/section-orbs.js';
import { createSectionSpectrum } from './modules/section-spectrum.js';
import { createImageWave } from './modules/image-wave.js';
import { initScrollSpy } from './modules/scroll-spy.js';
import { createElectricBorders } from './modules/electric-border.js';

const hero = document.querySelector('.hero');
const stage = document.querySelector('[data-stage]');
const loop = new AnimationLoop(hero);
const interaction = new Interaction(hero, stage);
const getCanvas = () => document.querySelector('[data-particles]');

/* O Safari do iPhone só aplica :active (cartões de CONECTE acendendo sob o
   dedo) quando a página tem algum ouvinte de touchstart, mesmo vazio */
document.addEventListener('touchstart', () => {}, { passive: true });

function debounce(fn, wait) {
  let id;
  return (...args) => {
    clearTimeout(id);
    id = setTimeout(() => fn(...args), wait);
  };
}

/* ---------- Aparelhos de pouca potência ----------
   Celular (≤ 768 px) ou processador com até 4 núcleos: menos partículas.
   A grade de caracteres das seções só sai no celular ou com até 2 núcleos:
   muitos PCs com Windows têm 4 núcleos lógicos e, com o limite em 4, ficavam
   sem a grade no Chrome e no Firefox. */
const isMobileWidth = window.matchMedia('(max-width: 768px)').matches;
const cores = navigator.hardwareConcurrency || 8;
const isLowPower = isMobileWidth || cores <= 4;
/* Celular ou tablet: fica só a onda da Hero. A largura com toque cobre aparelhos
   (alguns Samsung) que se anunciam com hover; notebook com tela de toque segue
   como computador. */
const isTouchDevice = window.matchMedia('(hover: none) and (pointer: coarse)').matches
  || (isMobileWidth && navigator.maxTouchPoints > 0);
const skipCodeField = isMobileWidth || isTouchDevice || cores <= 2;

/* ---------- Densidade de partículas conforme o dispositivo ---------- */
function particleDensity() {
  if (window.matchMedia('(max-width: 768px)').matches) return 0.4;
  return isLowPower ? 0.75 : 1;
}

function supportsWebGL() {
  try {
    const probe = document.createElement('canvas');
    return Boolean(probe.getContext('webgl2') || probe.getContext('webgl'));
  } catch {
    return false;
  }
}

/**
 * Cria o renderizador de partículas: Three.js quando possível,
 * Canvas 2D estático como alternativa (CDN fora do ar, WebGL indisponível…).
 */
async function createParticles(canvas, field) {
  if (supportsWebGL()) {
    try {
      // Import dinâmico: o Three.js só é baixado se houver WebGL
      const { createParticleRenderer } = await import('./modules/particle-webgl.js');
      return { canvas, renderer: createParticleRenderer(canvas, stage, field, interaction) };
    } catch (error) {
      console.warn('[ATOMUZ] Three.js indisponível; usando partículas estáticas.', error);
      // Um canvas que já tentou WebGL não aceita contexto 2D: troca por um novo
      const fresh = canvas.cloneNode(false);
      canvas.replaceWith(fresh);
      canvas = fresh;
    }
  }
  return { canvas, renderer: new ParticleCanvas(canvas, stage, field) };
}

async function initParticles() {
  const initial = getCanvas();
  if (!initial || !stage) return;

  const field = createWaveField({ density: particleDensity() });
  const { canvas, renderer } = await createParticles(initial, field);

  renderer.resize();
  loop.add(renderer);
  requestAnimationFrame(() => canvas.classList.add('is-ready'));

  // Recalcula tamanho/posição quando a hero ou o palco mudam
  const onResize = debounce(() => renderer.resize(), 120);
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(onResize);
    observer.observe(canvas);
    observer.observe(stage);
  } else {
    window.addEventListener('resize', onResize);
  }
  // As fontes podem alterar levemente a altura da área inferior
  document.fonts?.ready.then(() => renderer.resize());
}

/* ---------- GSAP (sequência de entrada e transição do ENTER) ---------- */
async function loadGsap() {
  try {
    const { gsap } = await import('gsap');
    return gsap;
  } catch (error) {
    console.warn('[ATOMUZ] GSAP indisponível; Hero sem sequência de entrada.', error);
    return null;
  }
}

let introSequence = null;

async function initSequences() {
  const gsap = await loadGsap();
  const booting = document.documentElement.classList.contains('is-booting');

  // A entrada só roda se a Hero ainda estiver escondida (a trava de 3 s não
  // disparou) e o usuário não pediu movimento reduzido
  if (gsap && booting && !motionOff()) {
    introSequence = playIntro(gsap, hero);
  } else {
    document.documentElement.classList.remove('is-booting');
  }

  setupEnterTransition({
    gsap,
    link: document.querySelector('.enter'),
    frame: document.querySelector('.hero__frame'),
    canvas: getCanvas,
    isMotionOff: motionOff,
  });
}

/* ---------- Movimento ---------- */

// Pausa manual (botão "Pausar animações"), lembrada entre visitas
const MOTION_KEY = 'atomuz:motion';
const motionToggle = document.querySelector('.motion-toggle');
let userPaused = readPaused();

function readPaused() {
  try { return localStorage.getItem(MOTION_KEY) === 'paused'; } catch { return false; }
}
function savePaused(paused) {
  try {
    if (paused) localStorage.setItem(MOTION_KEY, 'paused');
    else localStorage.removeItem(MOTION_KEY);
  } catch { /* armazenamento bloqueado: a escolha vale só nesta visita */ }
}

/** Movimento desligado pelo sistema OU pelo botão de pausa. */
const motionOff = () => prefersReducedMotion() || userPaused;

function syncMotionToggle() {
  if (!motionToggle) return;
  // Com "movimento reduzido" no sistema a Hero já é estática: o botão some
  motionToggle.hidden = prefersReducedMotion();
  motionToggle.setAttribute('aria-pressed', String(userPaused));
}

motionToggle?.addEventListener('click', () => {
  userPaused = !userPaused;
  savePaused(userPaused);
  applyMotionPreference(motionOff());
  syncMotionToggle();
});

// Seções após a Hero: revelação suave ao rolar (segue a mesma regra de movimento)
const sectionReveal = createSectionReveal(document.querySelector('.site-sections') || document);
const atomDiagram = createAtomDiagram(document.querySelector('[data-atom-diagram]'));
// Orbs animados nos cabeçalhos das seções (<canvas data-orb>)
const sectionOrbs = createSectionOrbs(document.querySelector('.site-sections') || document);
// Borda elétrica animada apenas em PERFIL DO SISTEMA e PRÓXIMAS DATAS
const electricBorders = createElectricBorders(document.querySelectorAll('[data-electric-card]'));
// Espectro de frequências animado nos cabeçalhos (<canvas data-spectrum>)
const sectionSpectrum = createSectionSpectrum(document.querySelector('.site-sections') || document);
// O mesmo espectro no centro da navbar (só aparece no celular; no desktop o
// canvas fica escondido e, fora da tela, não anima). Como ele fica na tela o
// tempo todo, roda a 30 fps e com o brilho "barato" (ver section-spectrum.js)
const navSpectrum = createSectionSpectrum(document.querySelector('.nav'), { fps: 30, softGlow: true });
// Fundo interativo de caracteres: só no desktop, nas seções 01–04, 07 e 08.
// No celular era o efeito mais caro (~40 % do JS das animações nos primeiros
// segundos). Lista vazia = sem grade: createCodeField devolve um objeto com
// enable/disable que não fazem nada.
const codeFieldSections = ['#music', '#release', '#live', '#project', '#booking', '#connect']
  .map((id) => document.querySelector(id));
const codeField = createCodeField(skipCodeField ? [] : codeFieldSections);
// Celular/tablet: nas mesmas seções, igual à Hero — nada em repouso, só a
// onda de caracteres ao TOCAR. No desktop a lista fica vazia (sem efeito).
// (O modo { onScroll: true }, onda ao rolar, continua disponível em code-field.js.)
const mobileWave = createCodeField(
  isMobileWidth || isTouchDevice ? codeFieldSections : [],
  { rippleOnly: true },
);
// Na Hero, só a onda de caracteres ao clicar (sem grade em repouso)
const heroWave = createCodeField([hero], { rippleOnly: true });
// Próximas datas: tira o evento que já passou antes do idioma (que traduz o aviso)
initUpcoming();
// Idioma antes do formulário (ele lê os textos no idioma atual)
initI18n();
// Indicador de seção ativa no menu de navegação (ScrollSpy)
initScrollSpy();
// Cópias das fotos da MÍDIA para o loop contínuo: o CSS desliza cada fileira
// 50 %, então ela precisa estar repetida uma vez. As cópias são só visuais
// (sem texto alternativo, fora do leitor de tela) e o CSS só as mostra com o
// loop ligado. Precisam existir antes do visualizador e da onda líquida.
for (const track of document.querySelectorAll('#media .media-row__track')) {
  for (const item of [...track.children]) {
    const clone = item.cloneNode(true);
    clone.classList.add('media-item--clone');
    clone.setAttribute('aria-hidden', 'true');
    clone.querySelector('img').alt = '';
    track.append(clone);
  }
}
// Firefox não carrega fotos com loading="lazy" que entram na tela só pelo
// deslize do loop (transform animado no CSS): ficava só a primeira foto.
// Quando a MÍDIA chega perto, todas as fotos dela passam a carregar já.
const mediaSection = document.querySelector('#media');
if (mediaSection && 'IntersectionObserver' in window) {
  const mediaLoader = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    mediaLoader.disconnect();
    for (const img of mediaSection.querySelectorAll('img[loading="lazy"]')) img.loading = 'eager';
  }, { rootMargin: '600px 0px' });
  mediaLoader.observe(mediaSection);
}
// Fotos da MÍDIA: olho no hover e visualizador em tela cheia
createMediaViewer(document.querySelector('#media'));
// Onda líquida no hover das fotos da MÍDIA e da capa do lançamento (só no
// computador; ver image-wave.js)
const imageWave = createImageWave([
  ...[...document.querySelectorAll('.media-item')]
    .map((host) => ({ host, img: host.querySelector('img') })),
  ...[...document.querySelectorAll('.release-art__frame')]
    .map((host) => ({ host, img: host.querySelector('img') })),
]);
initBookingForm(document.querySelector('[data-booking-form]'));
// AO VIVO: janelinha com as opções de ingresso (WhatsApp ou Sympla)
initTicketPicker();
// Players do Spotify/SoundCloud: só depois do load e perto da tela
initLazyEmbeds(document.querySelector('.site-sections') || document);

function applyMotionPreference(reduce) {
  if (reduce) {
    sectionReveal.disable();
    atomDiagram.disable();
    sectionOrbs.disable();
    electricBorders.disable();
    sectionSpectrum.disable();
    navSpectrum.disable();
    codeField.disable();
    mobileWave.disable();
    heroWave.disable();
    imageWave.disable();
  } else {
    sectionReveal.enable();
    atomDiagram.enable();
    sectionOrbs.enable();
    electricBorders.enable();
    sectionSpectrum.enable();
    navSpectrum.enable();
    codeField.enable();
    mobileWave.enable();
    heroWave.enable();
    imageWave.enable();
  }

  if (reduce) {
    introSequence?.finish();
    completeIntro();
    resetFx();
    interaction.reset();
    loop.stop();
    loop.reset();                       // volta ao quadro da referência
    hero.classList.remove('is-animated');
  } else {
    hero.classList.add('is-animated');
    loop.start();
  }
}

/* ---------- Inicialização ---------- */

// A interação vem primeiro: os demais sistemas leem os valores já suavizados
loop.add(interaction);


if (stage) {
  loop.add(createDepthLayers(stage, interaction));
  loop.add(createAtomSystem(stage, interaction));
  loop.add(createLogoEnergy(stage, interaction));
  // Chuva binária dentro das letras: só na entrada, no hover e no clique
  const matrixGroup = stage.querySelector('[data-logo-matrix]');
  const logoEl = stage.querySelector('[data-logo]');
  if (matrixGroup && logoEl) {
    loop.add(createLogoReveal(logoEl, createLogoMatrix(matrixGroup), interaction, hero));
  }
  loop.add(createCircuitSystem(stage, interaction));
}
loop.add(createHudSystem(hero));

applyMotionPreference(motionOff());
syncMotionToggle();
onMotionPreferenceChange(() => {
  applyMotionPreference(motionOff());
  syncMotionToggle();
});

initParticles();
initSequences();
