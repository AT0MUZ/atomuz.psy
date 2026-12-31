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

/* ---------- Telefone: +000 (000) 00000-0000 ----------
   O tamanho do código do país varia: 1 dígito (1 e 7), 2 dígitos (lista
   abaixo) ou 3 (todos os outros). Nenhum código é começo de outro, por isso
   dá para separar o código do resto do número enquanto a pessoa digita. */
const TWO_DIGIT_CODES = new Set(('20 27 30 31 32 33 34 36 39 40 41 43 44 45 46 47 48 49 51 52 53 54 55 56 57 58 '
  + '60 61 62 63 64 65 66 81 82 84 86 90 91 92 93 94 95 98').split(' '));

/** Separa o texto em código do país e número nacional (só dígitos).
    Sem "+", o código fica vazio: ainda não dá para saber o país. */
function parsePhone(text) {
  const plus = text.lastIndexOf('+');   // digitar "+" recomeça com outro país
  let digits = text.slice(plus + 1).replace(/\D/g, '');
  let international = plus >= 0;
  if (!international) {
    if (digits.startsWith('00')) {             // 00 = prefixo internacional
      digits = digits.slice(2);
      international = true;
    } else {
      digits = digits.replace(/^0(?=\d)/, '');  // 081 → 81
      international = digits.length > 11;       // longo demais para não ter código
    }
  }
  if (!international) return { international, code: '', number: digits };

  const size = /^[17]/.test(digits) ? 1 : TWO_DIGIT_CODES.has(digits.slice(0, 2)) ? 2 : 3;
  const code = digits.slice(0, size);
  let number = digits.slice(size);
  if (code === '55') number = number.replace(/^0/, '').slice(0, 11);
  else number = number.slice(0, code === '1' ? 10 : 15 - code.length);
  return { international, code, number };
}

/** Os separadores só entram quando há dígito depois deles, para o apagar não travar. */
function formatPhone(text) {
  const { international, code, number } = parsePhone(text);
  // DDD do Brasil: sempre 2 dígitos; outros países: até 3. Sem código, segue o Brasil
  const brazilian = code === '55' || !international;
  const areaSize = brazilian ? 2 : 3;
  const area = number.slice(0, areaSize);
  const rest = number.slice(areaSize);
  // Brasil: celular 00000-0000 e fixo 0000-0000; outros países: 000-0000…
  const split = !brazilian ? 3 : rest.startsWith('9') ? 5 : 4;
  let out = international ? `+${code}` : '';
  if (area) out += `${out && ' '}(${area}`;
  if (rest) out += `) ${rest.slice(0, split)}`;
  if (rest.length > split) out += `-${rest.slice(split)}`;
  return out;
}

const BR_MOBILE = /^[1-9]{2}9\d{8}$/;
const BR_LANDLINE = /^[1-9]{2}[2-8]\d{7}$/;

function findPhoneError(text) {
  const { international, code, number } = parsePhone(text);
  const valid = code === '55' ? BR_MOBILE.test(number) || BR_LANDLINE.test(number)
    : code === '1' ? number.length === 10
      : number.length >= 6 && code.length + number.length >= 8;
  if (!international && number.length >= 10) return 'Inclua o código do país. Exemplo: +55 (81) 99999-9999';
  return valid && international ? '' : 'Número incompleto ou inválido. Confira o código do país e o DDD.';
}

/** Máscara do telefone. Devolve a função que conclui o número (ao sair ou enviar). */
function initPhoneField(input, country) {
  const countDigits = (text) => text.replace(/\D/g, '').length;

  input.addEventListener('input', (event) => {
    if (!input.value.trim()) return;
    // guarda quantos dígitos ficam depois do cursor, para ele não pular
    const after = countDigits(input.value.slice(input.selectionStart));
    input.value = formatPhone(input.value);
    let caret = input.value.length;
    while (caret > 1 && countDigits(input.value.slice(caret)) < after) caret -= 1;
    // apagando: pula os separadores, para o próximo toque alcançar um dígito
    if (event.inputType === 'deleteContentBackward') {
      while (caret > 1 && /\D/.test(input.value[caret - 1])) caret -= 1;
    }
    input.setSelectionRange(caret, caret);
  });

  function finish() {
    const { international, number } = parsePhone(input.value);
    if (!number) {
      input.value = '';   // só o "+" ou o código, sem número: conta como vazio
      return;
    }
    // Sem código, o +55 só entra se o número for do Brasil: celular (DDD + 9
    // dígitos começando em 9) ou, com o país Brasil escolhido, também fixo
    const home = country.value === HOME_COUNTRY;
    const brazilian = (BR_MOBILE.test(number) && (home || !country.value)) || (BR_LANDLINE.test(number) && home);
    if (!international && brazilian) input.value = formatPhone(`+55${number}`);
  }
  input.addEventListener('blur', finish);
  return finish;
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
  const phone = form.querySelector('#bk-whatsapp');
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
    if (field === phone) return findPhoneError(value);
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

  // antes dos avisos abaixo: eles leem o número já formatado
  const finishPhone = initPhoneField(phone, country);

  for (const field of fields) {
    // Ao sair do campo: avisa se o que foi digitado está errado. Campo vazio
    // só vira erro depois da tentativa de envio.
    field.addEventListener('blur', () => {
      const hasError = errors.get(field).message !== '';
      if (field.value.trim() || hasError || form.classList.contains('was-submitted')) validate(field);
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
  country.addEventListener('change', () => {
    syncState();
    finishPhone();   // o país escolhido pode completar o código do telefone
    if (phone.value) validate(phone);
  });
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
    finishPhone();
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
