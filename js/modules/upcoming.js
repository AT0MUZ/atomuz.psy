/* =========================================================================
   PRÓXIMAS DATAS (seção AO VIVO) · troca automática depois do evento
   -------------------------------------------------------------------------
   O painel .live-upcoming traz a data de término do evento em
   data-upcoming-ends (com fuso, ex.: 2026-11-29T12:00:00-03:00). Quando o
   relógio do visitante passa dessa data:
     - saem os elementos marcados com data-upcoming-event (dados do evento,
       botões e a janelinha de ingressos);
     - entra o aviso "Nenhuma data anunciada", guardado no
       <template data-upcoming-empty> dentro do painel.
   Roda antes do i18n, para o aviso também ser traduzido. Sem JS, o evento
   continua aparecendo como está no HTML.
   ========================================================================= */
export function initUpcoming(root = document) {
  const panel = root.querySelector('[data-upcoming-ends]');
  if (!panel) return;

  const ends = Date.parse(panel.dataset.upcomingEnds);
  if (Number.isNaN(ends) || Date.now() < ends) return;   // evento ainda vale

  root.querySelectorAll('[data-upcoming-event]').forEach((el) => el.remove());

  const empty = panel.querySelector('template[data-upcoming-empty]');
  if (empty) panel.append(empty.content.cloneNode(true));
}
