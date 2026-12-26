/* =========================================================================
   SCROLLSPY (indicador de seção ativa na navbar)
   -------------------------------------------------------------------------
   Usa IntersectionObserver para marcar com .is-active (e aria-current) o
   link do menu correspondente à seção visível na tela. Funciona pelo hash
   (#project, #music, #live, #media, #booking), então continua funcionando
   normalmente na troca de idioma PT/EN.
   ========================================================================= */

// Mapeia seções intermediárias sem link próprio para o item anterior do menu;
// na Hero (#inicio) nenhum item fica ativo.
const SECTION_TO_NAV = {
  inicio: null,
  project: 'project',
  release: 'project',
  music: 'music',
  connect: 'music',
  live: 'live',
  media: 'media',
  atom: 'media',
  booking: 'booking',
};

export function initScrollSpy() {
  const links = [...document.querySelectorAll('.nav__menu a[href^="#"]')];
  if (!links.length || !('IntersectionObserver' in window)) return;

  const linkById = new Map();
  for (const link of links) {
    const id = link.getAttribute('href').slice(1);
    if (id) linkById.set(id, link);
  }

  const sections = Object.keys(SECTION_TO_NAV)
    .map((id) => document.getElementById(id))
    .filter(Boolean);
  if (!sections.length) return;

  const visible = new Set();
  let currentId = null;
  let locked = false;
  let lockTimer = 0;

  function setActive(id) {
    currentId = id || null;
    for (const [linkId, link] of linkById) {
      const isActive = linkId === currentId;
      link.classList.toggle('is-active', isActive);
      if (isActive) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }

  function syncFromVisible() {
    if (!visible.size) return;
    // Escolhe a seção visível mais abaixo na ordem do documento
    for (let i = sections.length - 1; i >= 0; i -= 1) {
      const sec = sections[i];
      if (visible.has(sec.id)) {
        setActive(SECTION_TO_NAV[sec.id]);
        return;
      }
    }
  }

  function releaseLock() {
    if (!locked) return;
    locked = false;
    clearTimeout(lockTimer);
    syncFromVisible();
  }

  function lockTemporarily() {
    locked = true;
    clearTimeout(lockTimer);
    lockTimer = window.setTimeout(releaseLock, 1000);
  }

  // Faixa de leitura na parte superior-central da tela (abaixo da navbar fixa)
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target.id);
        else visible.delete(entry.target.id);
      }
      if (!locked) syncFromVisible();
    },
    { rootMargin: '-25% 0px -50% 0px', threshold: 0 },
  );

  for (const section of sections) observer.observe(section);

  // Atualiza imediatamente ao clicar em um item do menu
  for (const [linkId, link] of linkById) {
    link.addEventListener('click', () => {
      setActive(linkId);
      lockTemporarily();
    });
  }

  // Voltar para a Hero pelo logo limpa o indicador imediatamente
  document.querySelector('.nav__brand')?.addEventListener('click', () => {
    setActive(null);
    lockTemporarily();
  });

  // Libera a trava assim que o scroll termina ou o usuário assume o controle
  window.addEventListener('scrollend', releaseLock, { passive: true });
  window.addEventListener('wheel', releaseLock, { passive: true });
  window.addEventListener('touchmove', releaseLock, { passive: true });

  // Mantém a marcação consistente após troca de idioma (PT/EN)
  document.addEventListener('atomuz:langchange', () => setActive(currentId));
}
