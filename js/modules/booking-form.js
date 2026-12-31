/* =========================================================================
   FORMULÁRIO DE BOOKING (Web3Forms)
   -------------------------------------------------------------------------
   Envia os dados para o Web3Forms sem sair da página e
   mostra o resultado na área de status (lida por leitores de tela).
   Se o JS falhar, o formulário continua funcionando pelo `action` do HTML.

   O endereço vem do `action` do formulário e o destino, da chave no campo
   `access_key` (index.html). Se o envio falhar, o link de e-mail da mensagem
   de erro já abre com o pedido preenchido, para o contato não se perder.
   ========================================================================= */
import { t } from './i18n.js';

const BOOKING_EMAIL = 'atomuz.audio@gmail.com';

export function initBookingForm(form) {
  if (!form) return;
  const status = form.querySelector('[data-booking-status]');
  const button = form.querySelector('button[type="submit"]');
  const label = form.querySelector('[data-submit-label]');
  // rótulo de repouso no idioma atual (pode mudar depois do carregamento)
  const idleLabel = () => t('ENVIAR SOLICITAÇÃO');

  // textContent grava só texto: nada do que chega aqui vira HTML na página
  function setStatus(type, text) {
    status.className = `booking-form__status${type ? ` is-${type}` : ''}`;
    status.textContent = text;
  }

  // Link de e-mail com assunto e campos preenchidos pelo visitante
  function mailtoLink() {
    const lines = [...form.querySelectorAll('.booking-field input, .booking-field textarea')]
      .filter((field) => field.value.trim())
      .map((field) => `${field.name}: ${field.value.trim()}`);
    const subject = encodeURIComponent('Booking ATOMUZ');
    return `mailto:${BOOKING_EMAIL}?subject=${subject}&body=${encodeURIComponent(lines.join('\r\n'))}`;
  }

  // Mensagem de erro com o e-mail clicável no fim
  function setErrorStatus() {
    const link = document.createElement('a');
    link.href = mailtoLink();
    link.textContent = BOOKING_EMAIL;
    setStatus('error', `${t('Não foi possível enviar agora. Tente de novo ou escreva para')} `);
    status.append(link, '.');
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    form.classList.add('was-submitted');
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }

    button.disabled = true;
    if (label) label.textContent = t('ENVIANDO…');
    setStatus('', '');

    try {
      if (!form.elements.access_key.value) throw new Error('access_key do Web3Forms não configurada no index.html');
      const response = await fetch(form.action, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new FormData(form),
      });
      const data = await response.json().catch(() => ({}));
      // o Web3Forms responde { success: true | false, message }
      if (!response.ok || data.success !== true) throw new Error(data.message || response.status);

      form.reset();
      form.classList.remove('was-submitted');
      setStatus('success', t('Solicitação enviada! Valeu pelo convite, te respondo por e-mail assim que puder.'));
    } catch (error) {
      console.warn('[ATOMUZ] Falha no envio do booking:', error);
      setErrorStatus();
    } finally {
      button.disabled = false;
      if (label) label.textContent = idleLabel();
    }
  });
}
