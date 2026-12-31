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
import { currentLang, t } from './i18n.js';

const BOOKING_EMAIL = 'atomuz.audio@gmail.com';

// Códigos ISO dos países; os nomes vêm do navegador (Intl), em português ou inglês
const COUNTRIES = ('AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI CV KH CM CA CF TD '
  + 'CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW '
  + 'GY HT VA HN HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV ML '
  + 'MT MH MR MU MX FM MD MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG MK NO OM PK PW PS PA PG PY PE PH PL PT PR QA RO '
  + 'RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA SS ES LK SD SR SE CH SY TW TJ TZ TH TL TG TO TT TN TR '
  + 'TM TV UG UA AE GB US UY UZ VU VE VN YE ZM ZW').split(' ');
const HOME_COUNTRY = 'Brasil';

/** Preenche o select de país: Brasil primeiro, os demais em ordem alfabética.
    O `value` fica sempre em português, para o e-mail chegar igual nos dois idiomas. */
function fillCountries(select) {
  if (!window.Intl?.DisplayNames) return;   // navegador antigo: ficam as opções do HTML
  const lang = currentLang() === 'en' ? 'en' : 'pt-BR';
  const ptNames = new Intl.DisplayNames('pt-BR', { type: 'region' });
  const names = new Intl.DisplayNames(lang, { type: 'region' });
  const chosen = select.value;
  const options = COUNTRIES
    .map((code) => ({ code, label: names.of(code), value: code === 'BR' ? HOME_COUNTRY : ptNames.of(code) }))
    .sort((a, b) => (b.code === 'BR') - (a.code === 'BR') || a.label.localeCompare(b.label, lang))
    .map(({ label, value }) => new Option(label, value));
  select.replaceChildren(new Option(t('Selecione o país'), ''), ...options);
  select.value = chosen;
}

/** "DD/MM/AAAA" → Date; null se a data não existir (ex.: 31/02/2027). */
function parseDate(text) {
  const match = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const [day, month, year] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

const pad = (number) => String(number).padStart(2, '0');

function startOfToday() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
}

/** Máscara da data e botão que abre o calendário do navegador. */
function initDateField(input, native, button, onPick) {
  input.addEventListener('input', (event) => {
    // só formata com o cursor no fim, para não atrapalhar correções no meio
    if (event.inputType?.startsWith('delete') || input.selectionStart !== input.value.length) return;
    const digits = input.value.replace(/\D/g, '').slice(0, 8);
    let text = digits.slice(0, 2);
    if (digits.length >= 2) text += `/${digits.slice(2, 4)}`;
    if (digits.length >= 4) text += `/${digits.slice(4)}`;
    input.value = text;
  });

  if (typeof native.showPicker !== 'function') return;   // sem calendário: só digitação
  button.hidden = false;
  button.addEventListener('click', () => {
    const today = startOfToday();
    const date = parseDate(input.value);
    const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    native.min = iso(today);
    native.value = date ? iso(date) : '';
    try { native.showPicker(); } catch { input.focus(); }
  });
  native.addEventListener('change', () => {
    input.value = native.value.split('-').reverse().join('/');
    onPick();
  });
}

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

  /* ---------- Validação: mensagem embaixo de cada campo ---------- */
  form.noValidate = true;   // troca os balões do navegador pelas mensagens próprias
  const date = form.querySelector('#bk-date');
  const country = form.querySelector('#bk-country');
  const state = form.querySelector('#bk-state');
  const region = form.querySelector('#bk-region');
  const fields = [...form.querySelectorAll('.booking-field :is(input, select, textarea)[name]')];
  const errors = new Map();   // campo → { box, message (em português) }

  for (const field of fields) {
    const box = document.createElement('p');
    box.className = 'booking-field__error';
    box.id = `${field.id}-error`;
    field.closest('.booking-field').append(box);
    errors.set(field, { box, message: '' });
  }

  function findError(field) {
    const value = field.value.trim();
    if (field.disabled) return '';
    if (!value) {
      if (!field.required) return '';
      if (field.id === 'bk-name') return 'Informe seu nome completo.';
      if (field.id === 'bk-email') return 'Informe seu e-mail.';
      return 'Preencha este campo.';
    }
    if (field.type === 'email' && !field.validity.valid) return 'E-mail inválido. Exemplo: nome@dominio.com';
    if (field === date) {
      const parsed = parseDate(value);
      if (!parsed) return 'Data inválida. Use o formato DD/MM/AAAA.';
      if (parsed < startOfToday()) return 'Escolha uma data a partir de hoje.';
    }
    return '';
  }

  function showError(field, message) {
    const entry = errors.get(field);
    entry.message = message;
    entry.box.textContent = message ? t(message) : '';
    if (message) {
      field.setAttribute('aria-invalid', 'true');
      field.setAttribute('aria-describedby', entry.box.id);
    } else {
      field.removeAttribute('aria-invalid');
      field.removeAttribute('aria-describedby');
    }
    return !message;
  }

  const validate = (field) => showError(field, findError(field));

  for (const field of fields) {
    // Ao sair do campo: avisa se o que foi digitado está errado. Campo vazio
    // só vira erro depois da tentativa de envio.
    field.addEventListener('blur', () => {
      if (field.value.trim() || form.classList.contains('was-submitted')) validate(field);
    });
    // Enquanto corrige: o erro some assim que o valor fica certo
    const recheck = () => { if (errors.get(field).message && !findError(field)) showError(field, ''); };
    field.addEventListener('input', recheck);
    field.addEventListener('change', recheck);
  }

  /* ---------- Data, país e estado ---------- */
  initDateField(date, form.querySelector('[data-date-native]'), form.querySelector('[data-date-button]'), () => validate(date));

  // Brasil: lista de estados. Outro país: campo de texto. Sem país: aguardando.
  function syncState() {
    const abroad = country.value !== '' && country.value !== HOME_COUNTRY;
    state.hidden = abroad;
    state.disabled = country.value !== HOME_COUNTRY;   // campo desativado não é enviado
    region.hidden = !abroad;
    region.disabled = !abroad;
    form.querySelector('label[for="bk-state"], label[for="bk-region"]').htmlFor = abroad ? 'bk-region' : 'bk-state';
    if (state.disabled) state.value = '';
    if (!abroad) region.value = '';
    state.options[0].textContent = t(state.disabled ? 'Escolha o país primeiro' : 'Selecione o estado');
    showError(state, '');
    showError(region, '');
  }

  fillCountries(country);
  syncState();
  country.addEventListener('change', syncState);
  document.addEventListener('atomuz:langchange', () => {
    fillCountries(country);
    state.options[0].textContent = t(state.disabled ? 'Escolha o país primeiro' : 'Selecione o estado');
    for (const { box, message } of errors.values()) if (message) box.textContent = t(message);
  });

  // Link de e-mail com assunto e campos preenchidos pelo visitante
  function mailtoLink() {
    const lines = fields
      .filter((field) => !field.disabled && field.value.trim())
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
    const invalid = fields.filter((field) => !validate(field));
    if (invalid.length) {
      setStatus('', '');
      invalid[0].focus();   // leva ao primeiro campo com erro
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
      syncState();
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
