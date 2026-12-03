import {
  CATEGORIES,
  DATE_OPTIONS,
  MASTERS,
  SALON_CONFIG,
  SERVICES,
  SMART_GOALS_BY_ZONE,
  SMART_MASTER_PREFERENCES,
  SMART_TIME_OPTIONS,
  SMART_ZONES,
  TIME_INTERVALS,
} from './data.js';
import { trackEvent } from './analytics.js';

const DISMISSED_KEY = 'sable_quiz_dismissed';

const CHECK_ICON = `<svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M2.2 6.2L4.8 8.8L9.8 3.2" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const SPARK_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/></svg>`;

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatUzPhone(raw) {
  let digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('998')) {
    digits = digits.slice(0, 12);
  } else if (digits.length <= 9) {
    digits = `998${digits}`.slice(0, 12);
  } else {
    digits = digits.slice(0, 15);
    return `+${digits}`;
  }

  const p1 = digits.slice(0, 3);
  const p2 = digits.slice(3, 5);
  const p3 = digits.slice(5, 8);
  const p4 = digits.slice(8, 10);
  const p5 = digits.slice(10, 12);

  let formatted = `+${p1}`;
  if (p2) formatted += ` (${p2}`;
  if (p2.length === 2 && (p3 || raw.length > 7)) formatted += ')';
  if (p3) formatted += ` ${p3}`;
  if (p4) formatted += `-${p4}`;
  if (p5) formatted += `-${p5}`;
  return formatted;
}

function getTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createQuizEngine() {
  const backdrop = document.getElementById('quiz-backdrop');
  const panel = document.getElementById('quiz-panel');
  const bodyEl = document.getElementById('quiz-body');
  const backBtn = document.getElementById('quiz-back-btn');
  const closeBtn = document.getElementById('quiz-close-btn');
  const counterEl = document.getElementById('quiz-step-counter');
  const progressFill = document.getElementById('quiz-progress-fill');
  const contextBanner = document.getElementById('quiz-context-banner');
  const contextText = document.getElementById('quiz-context-text');
  const contextClearBtn = document.getElementById('quiz-context-clear');
  const floatingPill = document.getElementById('floating-quiz-pill');
  const sheetHandle = document.getElementById('quiz-sheet-handle');

  let adminTelegramUsername = SALON_CONFIG.adminTelegramUsername;
  let lastFocusedElement = null;
  let autoAdvanceTimer = null;

  const quizState = {
    isOpen: false,
    currentStep: 'fork', // fork | a1_category | a1_service | a2_master | a3_timing | b1_zone | b2_goal | b3_prefs | b_result | contacts | success
    history: [],
    branch: null, // fast_booking | smart_selection
    preselectedMaster: null,
    preselectedService: null,
    answers: {
      categoryId: '',
      category: '',
      service: '',
      goal: '',
      recommendation: null,
      master: '',
      preferredDate: 'Завтра',
      customDate: '',
      preferredTime: 'Вечер (17:00–21:00)',
    },
    form: {
      name: '',
      phone: '+998 ',
      telegramUsername: '',
      contactMethod: 'telegram',
      comment: '',
      consent: true,
      honeypot: '',
    },
    submitting: false,
    serverError: '',
    fieldErrors: {},
    submittedLeadId: null,
  };

  // Fetch public runtime config (e.g., admin Telegram handle for fallback link)
  fetch('/api/v1/config')
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data?.adminTelegramUsername) {
        adminTelegramUsername = data.adminTelegramUsername;
      }
    })
    .catch(() => {});

  function resetAnswers() {
    quizState.history = [];
    quizState.branch = null;
    quizState.preselectedMaster = null;
    quizState.preselectedService = null;
    quizState.answers = {
      categoryId: '',
      category: '',
      service: '',
      goal: '',
      recommendation: null,
      master: '',
      preferredDate: 'Завтра',
      customDate: '',
      preferredTime: 'Вечер (17:00–21:00)',
    };
    quizState.serverError = '';
    quizState.fieldErrors = {};
    quizState.submitting = false;
  }

  function getProgressInfo() {
    const map = {
      fork: { step: 0, total: 4, pct: 8 },
      a1_category: { step: 1, total: 4, pct: 22 },
      a1_service: { step: 1, total: 4, pct: 32 },
      a2_master: { step: 2, total: 4, pct: 55 },
      a3_timing: { step: 3, total: 4, pct: 78 },
      b1_zone: { step: 1, total: 4, pct: 25 },
      b2_goal: { step: 2, total: 4, pct: 50 },
      b3_prefs: { step: 3, total: 4, pct: 72 },
      b_result: { step: 3, total: 4, pct: 85 },
      contacts: { step: 4, total: 4, pct: 95 },
      success: { step: 4, total: 4, pct: 100 },
    };
    return map[quizState.currentStep] || { step: 1, total: 4, pct: 25 };
  }

  function updateChrome() {
    const { step, total, pct } = getProgressInfo();
    progressFill.style.width = `${pct}%`;

    if (quizState.currentStep === 'fork') {
      counterEl.textContent = 'СТАРТ';
    } else if (quizState.currentStep === 'success') {
      counterEl.textContent = 'ГОТОВО';
    } else {
      counterEl.textContent = `0${step} / 0${total}`;
    }

    const canGoBack = quizState.history.length > 0 && quizState.currentStep !== 'success';
    backBtn.classList.toggle('is-hidden', !canGoBack);

    const contextParts = [];
    if (quizState.preselectedMaster) {
      contextParts.push(`Мастер: ${quizState.preselectedMaster}`);
    }
    if (quizState.preselectedService) {
      contextParts.push(`Услуга: ${quizState.preselectedService}`);
    }

    if (contextParts.length > 0 && quizState.currentStep !== 'success') {
      contextText.textContent = contextParts.join(' • ');
      contextBanner.hidden = false;
    } else {
      contextBanner.hidden = true;
    }
  }

  function goToStep(nextStep, { pushHistory = true } = {}) {
    clearTimeout(autoAdvanceTimer);
    if (pushHistory && quizState.currentStep && quizState.currentStep !== nextStep) {
      quizState.history.push(quizState.currentStep);
    }
    quizState.currentStep = nextStep;
    render();
    bodyEl.scrollTop = 0;
  }

  function goBack() {
    clearTimeout(autoAdvanceTimer);
    if (quizState.history.length === 0) return;
    quizState.currentStep = quizState.history.pop();
    quizState.serverError = '';
    render();
    bodyEl.scrollTop = 0;
  }

  function autoAdvance(nextStep) {
    clearTimeout(autoAdvanceTimer);
    autoAdvanceTimer = setTimeout(() => {
      goToStep(nextStep, { pushHistory: true });
    }, 200);
  }

  function renderFork() {
    return `
      <div class="quiz-step">
        <span class="eyebrow">Персональная запись</span>
        <h3 class="quiz-title">Поможем с выбором или сразу запишем к мастеру</h3>
        <p class="quiz-subtitle">Ответьте на 4 коротких вопроса за минуту — мы подготовим свободное время и закрепим комплимент.</p>
        <div class="quiz-bonus-pill">
          ${SPARK_ICON}
          <span>Комплимент к первому визиту: −10% на любую услугу</span>
        </div>
        <div class="quiz-options">
          <button type="button" class="quiz-option" data-action="choose-branch" data-branch="fast_booking">
            <span class="quiz-option__content">
              <span class="quiz-option__title">Я точно знаю, какая услуга мне нужна</span>
              <span class="quiz-option__desc">Выбрать направление, мастера и удобное время визита</span>
            </span>
            <span class="quiz-option__check">${CHECK_ICON}</span>
          </button>
          <button type="button" class="quiz-option" data-action="choose-branch" data-branch="smart_selection">
            <span class="quiz-option__content">
              <span class="quiz-option__title">Не могу определиться с услугой — помогите подобрать</span>
              <span class="quiz-option__desc">Подберем оптимальную процедуру под вашу задачу за 30 секунд</span>
            </span>
            <span class="quiz-option__check">${CHECK_ICON}</span>
          </button>
        </div>
      </div>
    `;
  }

  function renderBranchACategory() {
    const cards = CATEGORIES.map((cat) => {
      const selected = quizState.answers.categoryId === cat.id;
      const count = (SERVICES[cat.id] || []).length;
      return `
        <button type="button" class="quiz-option ${selected ? 'is-selected' : ''}" data-action="a-category" data-category-id="${cat.id}">
          <span class="quiz-option__content">
            <span class="quiz-option__title">${escapeHtml(cat.label)}</span>
            <span class="quiz-option__desc">${count} основных направления</span>
          </span>
          <span class="quiz-option__check">${CHECK_ICON}</span>
        </button>
      `;
    }).join('');

    return `
      <div class="quiz-step">
        <span class="eyebrow">Быстрая запись • Шаг 1</span>
        <h3 class="quiz-title">Выберите направление</h3>
        <p class="quiz-subtitle">На следующем шаге вы сможете отметить конкретную процедуру.</p>
        <div class="quiz-options">${cards}</div>
      </div>
    `;
  }

  function renderBranchAService() {
    const list = SERVICES[quizState.answers.categoryId] || [];
    const cards = list
      .map((srv) => {
        const selected = quizState.answers.service === srv.name;
        return `
          <button type="button" class="quiz-option ${selected ? 'is-selected' : ''}" data-action="a-service" data-service="${escapeHtml(srv.name)}">
            <span class="quiz-option__content">
              <span class="quiz-option__title">${escapeHtml(srv.name)}</span>
              <span class="quiz-option__desc tabular">${escapeHtml(srv.price)} • ${escapeHtml(srv.duration)}</span>
            </span>
            <span class="quiz-option__check">${CHECK_ICON}</span>
          </button>
        `;
      })
      .join('');

    return `
      <div class="quiz-step">
        <span class="eyebrow">${escapeHtml(quizState.answers.category)} • Шаг 1</span>
        <h3 class="quiz-title">Какая процедура вас интересует?</h3>
        <p class="quiz-subtitle">Если потребуется коррекция объема работы, мастер согласует всё на диагностике.</p>
        <div class="quiz-options">${cards}</div>
      </div>
    `;
  }

  function renderBranchAMaster() {
    const filtered = MASTERS.filter((m) => m.categoryId === quizState.answers.categoryId);
    const anyLabel = 'Любой свободный мастер — хочу ближайшее время';

    const masterCards = filtered
      .map((m) => {
        const selected = quizState.answers.master === m.name;
        return `
          <button type="button" class="quiz-option quiz-option--master ${selected ? 'is-selected' : ''}" data-action="a-master" data-master="${escapeHtml(m.name)}">
            <span class="quiz-master-left">
              <img class="quiz-master-avatar editorial-photo" src="${m.image}" alt="${escapeHtml(m.name)}" width="48" height="48">
              <span class="quiz-option__content">
                <span class="quiz-option__title">${escapeHtml(m.name)}</span>
                <span class="quiz-option__desc">${escapeHtml(m.grade)} • ${escapeHtml(m.experience)}</span>
              </span>
            </span>
            <span class="quiz-option__check">${CHECK_ICON}</span>
          </button>
        `;
      })
      .join('');

    const emptyNotice =
      filtered.length === 0
        ? `<p class="quiz-subtitle">Для выбранного направления администратор подберет ближайшего свободного специалиста.</p>`
        : `<p class="quiz-subtitle">Выберите конкретного специалиста или отметьте ближайшую свободную запись.</p>`;

    const anySelected = quizState.answers.master === anyLabel;

    return `
      <div class="quiz-step">
        <span class="eyebrow">Выбор специалиста • Шаг 2</span>
        <h3 class="quiz-title">К кому вы хотите записаться?</h3>
        ${emptyNotice}
        <div class="quiz-options">
          ${masterCards}
          <button type="button" class="quiz-option quiz-option--master ${anySelected ? 'is-selected' : ''}" data-action="a-master" data-master="${escapeHtml(anyLabel)}">
            <span class="quiz-master-left">
              <span class="quiz-master-avatar quiz-master-avatar--any">${SPARK_ICON}</span>
              <span class="quiz-option__content">
                <span class="quiz-option__title">Мне не важно, главное — ближайшее свободное время</span>
                <span class="quiz-option__desc">Подберем первого свободного мастера с нужной специализацией</span>
              </span>
            </span>
            <span class="quiz-option__check">${CHECK_ICON}</span>
          </button>
        </div>
      </div>
    `;
  }

  function renderBranchATiming() {
    const dateChips = DATE_OPTIONS.map((d) => {
      const selected = quizState.answers.preferredDate === d;
      return `<button type="button" class="quiz-chip ${selected ? 'is-selected' : ''}" data-action="a-date" data-date="${escapeHtml(d)}">${escapeHtml(d)}</button>`;
    }).join('');

    const timeChips = TIME_INTERVALS.map((t) => {
      const selected = quizState.answers.preferredTime === t;
      return `<button type="button" class="quiz-chip tabular ${selected ? 'is-selected' : ''}" data-action="a-time" data-time="${escapeHtml(t)}">${escapeHtml(t)}</button>`;
    }).join('');

    const showDatePicker = quizState.answers.preferredDate === 'Выбрать дату';

    return `
      <div class="quiz-step">
        <span class="eyebrow">Время визита • Шаг 3</span>
        <h3 class="quiz-title">Когда вам удобно прийти?</h3>
        <p class="quiz-subtitle">Отметьте комфортный день и интервал — пришлем точные свободные часы.</p>

        <div class="quiz-field-group">
          <span class="quiz-field-label">Предпочтительный день</span>
          <div class="quiz-chips">${dateChips}</div>
        </div>

        ${
          showDatePicker
            ? `<div class="quiz-field-group">
                 <label class="form-label" for="quiz-custom-date">Укажите дату</label>
                 <input id="quiz-custom-date" type="date" class="form-input" min="${getTodayIso()}" value="${escapeHtml(quizState.answers.customDate || getTodayIso())}">
               </div>`
            : ''
        }

        <div class="quiz-field-group">
          <span class="quiz-field-label">Удобный интервал</span>
          <div class="quiz-chips">${timeChips}</div>
        </div>

        <div class="quiz-step-actions">
          <button type="button" class="btn btn--primary" data-action="a-timing-next">Перейти к контактам</button>
        </div>
      </div>
    `;
  }

  function renderBranchBZone() {
    const cards = SMART_ZONES.map((z) => {
      const selected = quizState.answers.categoryId === z.id;
      return `
        <button type="button" class="quiz-option ${selected ? 'is-selected' : ''}" data-action="b-zone" data-zone-id="${z.id}">
          <span class="quiz-option__content">
            <span class="quiz-option__title">${escapeHtml(z.label)}</span>
            <span class="quiz-option__desc">${escapeHtml(z.description)}</span>
          </span>
          <span class="quiz-option__check">${CHECK_ICON}</span>
        </button>
      `;
    }).join('');

    return `
      <div class="quiz-step">
        <span class="eyebrow">Умный подбор • Шаг 1</span>
        <h3 class="quiz-title">Что вы хотите преобразить в первую очередь?</h3>
        <p class="quiz-subtitle">Выберите зону внимания — дальше зададим один уточняющий вопрос.</p>
        <div class="quiz-options">${cards}</div>
      </div>
    `;
  }

  function renderBranchBGoal() {
    const zoneData = SMART_GOALS_BY_ZONE[quizState.answers.categoryId] || SMART_GOALS_BY_ZONE.hair;
    const cards = zoneData.options
      .map((opt) => {
        const selected = quizState.answers.goal === opt.label;
        return `
          <button type="button" class="quiz-option ${selected ? 'is-selected' : ''}" data-action="b-goal" data-goal-id="${opt.id}">
            <span class="quiz-option__content">
              <span class="quiz-option__title">${escapeHtml(opt.label)}</span>
            </span>
            <span class="quiz-option__check">${CHECK_ICON}</span>
          </button>
        `;
      })
      .join('');

    return `
      <div class="quiz-step">
        <span class="eyebrow">Умный подбор • Шаг 2</span>
        <h3 class="quiz-title">${escapeHtml(zoneData.question)}</h3>
        <p class="quiz-subtitle">На основе вашего ответа мы подберем точную процедуру и расскажем, почему она сработает.</p>
        <div class="quiz-options">${cards}</div>
      </div>
    `;
  }

  function renderBranchBPrefs() {
    const timeChips = SMART_TIME_OPTIONS.map((t) => {
      const selected = quizState.answers.preferredTime === t;
      return `<button type="button" class="quiz-chip tabular ${selected ? 'is-selected' : ''}" data-action="b-time" data-time="${escapeHtml(t)}">${escapeHtml(t)}</button>`;
    }).join('');

    const masterCards = SMART_MASTER_PREFERENCES.map((pref) => {
      const selected = quizState.answers.master === pref;
      return `
        <button type="button" class="quiz-option ${selected ? 'is-selected' : ''}" data-action="b-master-pref" data-master-pref="${escapeHtml(pref)}">
          <span class="quiz-option__content">
            <span class="quiz-option__title">${escapeHtml(pref)}</span>
          </span>
          <span class="quiz-option__check">${CHECK_ICON}</span>
        </button>
      `;
    }).join('');

    return `
      <div class="quiz-step">
        <span class="eyebrow">Пожелания к визиту • Шаг 3</span>
        <h3 class="quiz-title">Когда вам удобно и какой уровень мастера предпочтителен?</h3>

        <div class="quiz-field-group">
          <span class="quiz-field-label">Комфортное время</span>
          <div class="quiz-chips">${timeChips}</div>
        </div>

        <div class="quiz-field-group">
          <span class="quiz-field-label">Пожелание по специалисту</span>
          <div class="quiz-options">${masterCards}</div>
        </div>

        <div class="quiz-step-actions">
          <button type="button" class="btn btn--primary" data-action="b-show-result">Посмотреть рекомендацию</button>
        </div>
      </div>
    `;
  }

  function renderBranchBResult() {
    const rec = quizState.answers.recommendation || {
      recommendation: quizState.answers.service || 'Персональная консультация и уход',
      reason: 'Администратор и ведущий специалист подберут процедуру с учетом состояния волос и кожи.',
      duration: '1–2 часа',
      price: 'по прайсу салона',
    };

    return `
      <div class="quiz-step">
        <span class="eyebrow">Персональный подбор</span>
        <h3 class="quiz-title">Ваша рекомендация</h3>
        <p class="quiz-subtitle">Судя по вашим ответам, вам идеально подойдет эта процедура:</p>

        <div class="recommendation-card">
          <span class="eyebrow">${escapeHtml(quizState.answers.category)}</span>
          <h4 class="recommendation-card__title">${escapeHtml(rec.recommendation)}</h4>
          <p class="recommendation-card__reason">${escapeHtml(rec.reason)}</p>
          <div class="recommendation-card__meta tabular">
            <span>Ориентир по времени: ${escapeHtml(rec.duration)}</span>
            <span>Стоимость: ${escapeHtml(rec.price)}</span>
          </div>
        </div>

        <p class="quiz-subtitle">Наш администратор уточнит детали, подберет лучшего мастера под ваш бюджет и время и закрепит скидку 10% на первый визит.</p>

        <div class="quiz-step-actions">
          <button type="button" class="btn btn--primary" data-action="b-to-contacts">Закрепить рекомендацию и бонус −10%</button>
        </div>
      </div>
    `;
  }

  function renderContacts() {
    const { form, fieldErrors, serverError, submitting } = quizState;
    const directTgUrl = `https://t.me/${encodeURIComponent(adminTelegramUsername)}`;

    return `
      <div class="quiz-step">
        <span class="eyebrow">Финальный шаг • 04 / 04</span>
        <h3 class="quiz-title">Куда прислать свободные слоты и закрепить бонус 10%?</h3>
        <p class="quiz-subtitle">Данные нужны только для согласования времени визита — без рассылок и навязчивых звонков.</p>

        ${
          serverError
            ? `<div class="quiz-alert" role="alert">
                 <span>${escapeHtml(serverError)}</span>
                 <a class="btn btn--secondary btn--compact" href="${directTgUrl}" target="_blank" rel="noopener noreferrer">Написать напрямую в Telegram</a>
               </div>`
            : ''
        }

        <form id="quiz-contact-form" class="quiz-form" novalidate>
          <div class="hp-field" aria-hidden="true">
            <label for="quiz-website">Website</label>
            <input id="quiz-website" name="honeypot" type="text" tabindex="-1" autocomplete="off" value="${escapeHtml(form.honeypot)}">
          </div>

          <div class="form-field">
            <label class="form-label" for="quiz-name">Ваше имя *</label>
            <input
              id="quiz-name"
              name="name"
              type="text"
              class="form-input ${fieldErrors.name ? 'has-error' : ''}"
              placeholder="Например, Анна"
              maxlength="50"
              autocomplete="given-name"
              required
              value="${escapeHtml(form.name)}"
            >
            ${fieldErrors.name ? `<span class="form-error">${escapeHtml(fieldErrors.name)}</span>` : ''}
          </div>

          <div class="form-field">
            <label class="form-label" for="quiz-phone">Номер телефона *</label>
            <input
              id="quiz-phone"
              name="phone"
              type="tel"
              inputmode="tel"
              class="form-input tabular ${fieldErrors.phone ? 'has-error' : ''}"
              placeholder="+998 (90) 123-45-67"
              autocomplete="tel"
              required
              value="${escapeHtml(form.phone)}"
            >
            ${fieldErrors.phone ? `<span class="form-error">${escapeHtml(fieldErrors.phone)}</span>` : ''}
          </div>

          <div class="form-field">
            <span class="form-label">Предпочтительный способ связи</span>
            <div class="segmented-control" role="radiogroup" aria-label="Предпочтительный способ связи">
              <button type="button" class="segmented-btn ${form.contactMethod === 'telegram' ? 'is-active' : ''}" data-action="contact-method" data-method="telegram" role="radio" aria-checked="${form.contactMethod === 'telegram'}">Telegram</button>
              <button type="button" class="segmented-btn ${form.contactMethod === 'whatsapp' ? 'is-active' : ''}" data-action="contact-method" data-method="whatsapp" role="radio" aria-checked="${form.contactMethod === 'whatsapp'}">WhatsApp</button>
              <button type="button" class="segmented-btn ${form.contactMethod === 'call' ? 'is-active' : ''}" data-action="contact-method" data-method="call" role="radio" aria-checked="${form.contactMethod === 'call'}">Звонок</button>
            </div>
          </div>

          ${
            form.contactMethod === 'telegram'
              ? `<div class="form-field">
                   <label class="form-label" for="quiz-telegram">Ник в Telegram <span>(опционально, для быстрой связи)</span></label>
                   <input
                     id="quiz-telegram"
                     name="telegramUsername"
                     type="text"
                     class="form-input"
                     placeholder="@username"
                     maxlength="35"
                     value="${escapeHtml(form.telegramUsername)}"
                   >
                 </div>`
              : ''
          }

          <div class="form-field">
            <label class="form-label" for="quiz-comment">Комментарий <span>(опционально)</span></label>
            <textarea
              id="quiz-comment"
              name="comment"
              class="form-textarea"
              maxlength="300"
              placeholder="Например: волосы ниже плеч, аллергия на аммиак или нужен тихий зал"
            >${escapeHtml(form.comment)}</textarea>
            <div class="form-hint">
              <span>Любые важные детали для мастера</span>
              <span id="quiz-comment-count" class="tabular">${form.comment.length} / 300</span>
            </div>
          </div>

          <label class="consent-row">
            <input id="quiz-consent" name="consent" type="checkbox" ${form.consent ? 'checked' : ''}>
            <span>Соглашаюсь с <a href="#privacy" data-open-privacy>политикой обработки персональных данных</a> для оформления записи</span>
          </label>
          ${fieldErrors.consent ? `<span class="form-error">${escapeHtml(fieldErrors.consent)}</span>` : ''}

          <button type="submit" class="btn btn--primary" ${submitting ? 'disabled' : ''}>
            ${
              submitting
                ? `<span class="btn-spinner" aria-hidden="true"></span><span>Отправляем администратору...</span>`
                : 'Отправить заявку и закрепить бонус'
            }
          </button>
        </form>
      </div>
    `;
  }

  function renderSuccess() {
    const channelText = {
      telegram: 'Напишем вам в Telegram в течение 10 минут',
      whatsapp: 'Напишем вам в WhatsApp в течение 10 минут',
      call: 'Позвоним вам в течение 10 минут',
    }[quizState.form.contactMethod] || 'Администратор свяжется с вами в течение 10 минут';

    const timing = [
      quizState.answers.preferredDate === 'Выбрать дату'
        ? quizState.answers.customDate || 'По согласованию'
        : quizState.answers.preferredDate,
      quizState.answers.preferredTime,
    ]
      .filter(Boolean)
      .join(', ');

    return `
      <div class="quiz-step quiz-success">
        <div class="quiz-success__icon" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="M5 12.5L9.5 17L19 7.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </div>
        <div>
          <span class="eyebrow">Заявка принята</span>
          <h3 class="quiz-title">${escapeHtml(quizState.form.name)}, ваша заявка принята</h3>
          <p class="quiz-subtitle">${channelText}, чтобы подтвердить точное время визита.</p>
        </div>

        <div class="quiz-success__summary">
          <div class="quiz-success__row">
            <span>Услуга</span>
            <span>${escapeHtml(quizState.answers.service || quizState.answers.category)}</span>
          </div>
          <div class="quiz-success__row">
            <span>Мастер</span>
            <span>${escapeHtml(quizState.answers.master || 'Любой свободный мастер')}</span>
          </div>
          <div class="quiz-success__row">
            <span>Время</span>
            <span class="tabular">${escapeHtml(timing || 'По согласованию')}</span>
          </div>
          <div class="quiz-success__row">
            <span>Комплимент</span>
            <span>${escapeHtml(SALON_CONFIG.bonusText)}</span>
          </div>
        </div>

        <div class="quiz-step-actions" style="width:100%;">
          <button type="button" class="btn btn--secondary" data-action="close-success">Вернуться на сайт</button>
        </div>
      </div>
    `;
  }

  function render() {
    updateChrome();
    let html = '';
    switch (quizState.currentStep) {
      case 'fork':
        html = renderFork();
        break;
      case 'a1_category':
        html = renderBranchACategory();
        break;
      case 'a1_service':
        html = renderBranchAService();
        break;
      case 'a2_master':
        html = renderBranchAMaster();
        break;
      case 'a3_timing':
        html = renderBranchATiming();
        break;
      case 'b1_zone':
        html = renderBranchBZone();
        break;
      case 'b2_goal':
        html = renderBranchBGoal();
        break;
      case 'b3_prefs':
        html = renderBranchBPrefs();
        break;
      case 'b_result':
        html = renderBranchBResult();
        break;
      case 'contacts':
        html = renderContacts();
        break;
      case 'success':
        html = renderSuccess();
        break;
      default:
        html = renderFork();
    }
    bodyEl.innerHTML = html;
  }

  function validateForm() {
    const errors = {};
    const name = quizState.form.name.trim();
    const digits = quizState.form.phone.replace(/\D/g, '');

    if (name.length < 2 || name.length > 50) {
      errors.name = 'Введите имя (от 2 до 50 символов)';
    }
    if (digits.length < 9 || digits.length > 15) {
      errors.phone = 'Введите корректный номер телефона';
    }
    if (!quizState.form.consent) {
      errors.consent = 'Подтвердите согласие на обработку персональных данных';
    }
    return errors;
  }

  async function submitLead() {
    quizState.fieldErrors = validateForm();
    quizState.serverError = '';

    if (Object.keys(quizState.fieldErrors).length > 0) {
      render();
      return;
    }

    quizState.submitting = true;
    render();

    const resolvedDate =
      quizState.answers.preferredDate === 'Выбрать дату'
        ? quizState.answers.customDate || 'Выбранная дата'
        : quizState.answers.preferredDate;

    const payload = {
      branch: quizState.branch || 'fast_booking',
      client: {
        name: quizState.form.name.trim(),
        phone: quizState.form.phone.trim(),
        telegramUsername:
          quizState.form.contactMethod === 'telegram'
            ? quizState.form.telegramUsername.trim()
            : '',
        contactMethod: quizState.form.contactMethod,
        comment: quizState.form.comment.trim(),
      },
      quizData: {
        category: quizState.answers.category || 'Консультация',
        service: quizState.answers.service || '',
        goal: quizState.answers.goal || '',
        master: quizState.answers.master || 'Любой свободный мастер',
        preferredDate: resolvedDate || 'По согласованию',
        preferredTime: quizState.answers.preferredTime || 'По согласованию',
      },
      meta: {
        bonus: SALON_CONFIG.bonusText,
        sourceUrl: window.location.href,
        honeypot: quizState.form.honeypot || '',
      },
    };

    try {
      const response = await fetch('/api/v1/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok || !data.success) {
        if (response.status === 400 && Array.isArray(data.errors)) {
          const mapped = {};
          for (const err of data.errors) {
            if (err.field.includes('name')) mapped.name = err.message;
            else if (err.field.includes('phone')) mapped.phone = err.message;
            else quizState.serverError = err.message;
          }
          quizState.fieldErrors = mapped;
        } else {
          quizState.serverError =
            data.message ||
            'Не удалось отправить автоматически. Вы можете написать нам напрямую в Telegram.';
        }
        quizState.submitting = false;
        render();
        return;
      }

      quizState.submitting = false;
      quizState.submittedLeadId = data.leadId;
      trackEvent('quiz_lead_sent', {
        branch: payload.branch,
        category: payload.quizData.category,
        contact_method: payload.client.contactMethod,
      });

      try {
        sessionStorage.setItem(DISMISSED_KEY, '1');
      } catch {}

      goToStep('success', { pushHistory: false });
    } catch {
      quizState.submitting = false;
      quizState.serverError =
        'Не удалось отправить автоматически. Вы можете написать нам напрямую в Telegram.';
      render();
    }
  }

  function open({ step = 'fork', source = 'cta' } = {}) {
    if (!quizState.isOpen) {
      lastFocusedElement = document.activeElement;
    }
    quizState.isOpen = true;
    quizState.currentStep = step;
    backdrop.classList.add('is-open');
    backdrop.setAttribute('aria-hidden', 'false');
    document.body.classList.add('no-scroll');
    floatingPill?.classList.remove('is-visible');
    render();

    trackEvent('quiz_open', { source, initial_step: step });

    requestAnimationFrame(() => {
      closeBtn.focus();
    });
  }

  function close({ userDismissed = true } = {}) {
    clearTimeout(autoAdvanceTimer);
    quizState.isOpen = false;
    backdrop.classList.remove('is-open');
    backdrop.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('no-scroll');

    if (userDismissed) {
      try {
        sessionStorage.setItem(DISMISSED_KEY, '1');
      } catch {}
    }

    floatingPill?.classList.add('is-visible');

    if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
      lastFocusedElement.focus();
    }
  }

  function openQuizFresh(source = 'cta') {
    resetAnswers();
    open({ step: 'fork', source });
  }

  function openFastBooking(source = 'fast_cta') {
    resetAnswers();
    quizState.branch = 'fast_booking';
    quizState.history = ['fork'];
    trackEvent('quiz_branch_selected', { branch: 'fast_booking', source });
    open({ step: 'a1_category', source });
  }

  function openQuizWithMaster(masterName, categoryId) {
    resetAnswers();
    const cat = CATEGORIES.find((c) => c.id === categoryId) || CATEGORIES[0];
    quizState.branch = 'fast_booking';
    quizState.preselectedMaster = masterName;
    quizState.answers.categoryId = cat.id;
    quizState.answers.category = cat.label;
    quizState.answers.master = masterName;
    quizState.history = [];
    trackEvent('quiz_branch_selected', {
      branch: 'fast_booking',
      preselected_master: masterName,
    });
    open({ step: 'a1_service', source: 'master_card' });
  }

  function openQuizWithService(categoryId, serviceName, masterName = '') {
    resetAnswers();
    const cat = CATEGORIES.find((c) => c.id === categoryId) || CATEGORIES[0];
    quizState.branch = 'fast_booking';
    quizState.preselectedService = serviceName;
    quizState.answers.categoryId = cat.id;
    quizState.answers.category = cat.label;
    quizState.answers.service = serviceName;

    if (masterName) {
      quizState.preselectedMaster = masterName;
      quizState.answers.master = masterName;
      open({ step: 'a3_timing', source: 'portfolio_or_service' });
    } else {
      open({ step: 'a2_master', source: 'service_row' });
    }

    trackEvent('quiz_branch_selected', {
      branch: 'fast_booking',
      preselected_service: serviceName,
    });
  }

  // Click delegation inside Quiz body
  bodyEl.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'choose-branch') {
      const branch = btn.dataset.branch;
      quizState.branch = branch;
      if (branch === 'smart_selection') {
        quizState.preselectedMaster = null;
        quizState.preselectedService = null;
      }
      btn.classList.add('is-selected');
      trackEvent('quiz_branch_selected', { branch });
      autoAdvance(branch === 'fast_booking' ? 'a1_category' : 'b1_zone');
      return;
    }

    if (action === 'a-category') {
      const categoryId = btn.dataset.categoryId;
      const cat = CATEGORIES.find((c) => c.id === categoryId);
      if (!cat) return;
      quizState.answers.categoryId = cat.id;
      quizState.answers.category = cat.label;
      quizState.answers.service = '';
      if (!quizState.preselectedMaster) {
        quizState.answers.master = '';
      }
      bodyEl.querySelectorAll('.quiz-option').forEach((el) => el.classList.remove('is-selected'));
      btn.classList.add('is-selected');
      autoAdvance('a1_service');
      return;
    }

    if (action === 'a-service') {
      quizState.answers.service = btn.dataset.service;
      bodyEl.querySelectorAll('.quiz-option').forEach((el) => el.classList.remove('is-selected'));
      btn.classList.add('is-selected');
      autoAdvance(quizState.preselectedMaster ? 'a3_timing' : 'a2_master');
      return;
    }

    if (action === 'a-master') {
      quizState.answers.master = btn.dataset.master;
      bodyEl.querySelectorAll('.quiz-option').forEach((el) => el.classList.remove('is-selected'));
      btn.classList.add('is-selected');
      autoAdvance('a3_timing');
      return;
    }

    if (action === 'a-date') {
      quizState.answers.preferredDate = btn.dataset.date;
      if (btn.dataset.date === 'Выбрать дату' && !quizState.answers.customDate) {
        quizState.answers.customDate = getTodayIso();
      }
      render();
      return;
    }

    if (action === 'a-time') {
      quizState.answers.preferredTime = btn.dataset.time;
      render();
      return;
    }

    if (action === 'a-timing-next') {
      goToStep('contacts', { pushHistory: true });
      return;
    }

    if (action === 'b-zone') {
      const zone = SMART_ZONES.find((z) => z.id === btn.dataset.zoneId);
      if (!zone) return;
      quizState.answers.categoryId = zone.id;
      quizState.answers.category = zone.categoryLabel;
      quizState.answers.goal = '';
      quizState.answers.recommendation = null;
      bodyEl.querySelectorAll('.quiz-option').forEach((el) => el.classList.remove('is-selected'));
      btn.classList.add('is-selected');
      autoAdvance('b2_goal');
      return;
    }

    if (action === 'b-goal') {
      const zoneData = SMART_GOALS_BY_ZONE[quizState.answers.categoryId] || SMART_GOALS_BY_ZONE.hair;
      const opt = zoneData.options.find((o) => o.id === btn.dataset.goalId);
      if (!opt) return;
      quizState.answers.goal = opt.label;
      quizState.answers.service = opt.recommendation;
      quizState.answers.category = opt.categoryLabel;
      quizState.answers.recommendation = opt;
      if (!quizState.answers.master) {
        quizState.answers.master = SMART_MASTER_PREFERENCES[0];
      }
      bodyEl.querySelectorAll('.quiz-option').forEach((el) => el.classList.remove('is-selected'));
      btn.classList.add('is-selected');
      autoAdvance('b3_prefs');
      return;
    }

    if (action === 'b-time') {
      quizState.answers.preferredTime = btn.dataset.time;
      quizState.answers.preferredDate = btn.dataset.time === 'Выходные' ? 'В выходные' : 'Ближайшие дни';
      render();
      return;
    }

    if (action === 'b-master-pref') {
      quizState.answers.master = btn.dataset.masterPref;
      render();
      return;
    }

    if (action === 'b-show-result') {
      if (!quizState.answers.master) {
        quizState.answers.master = SMART_MASTER_PREFERENCES[1];
      }
      goToStep('b_result', { pushHistory: true });
      return;
    }

    if (action === 'b-to-contacts') {
      goToStep('contacts', { pushHistory: true });
      return;
    }

    if (action === 'contact-method') {
      quizState.form.contactMethod = btn.dataset.method;
      render();
      return;
    }

    if (action === 'close-success') {
      close({ userDismissed: true });
    }
  });

  // Live form input handling
  bodyEl.addEventListener('input', (event) => {
    const target = event.target;
    if (target.id === 'quiz-custom-date') {
      quizState.answers.customDate = target.value;
      return;
    }
    if (target.name === 'name') {
      quizState.form.name = target.value;
      delete quizState.fieldErrors.name;
    } else if (target.name === 'phone') {
      const formatted = formatUzPhone(target.value);
      target.value = formatted;
      quizState.form.phone = formatted;
      delete quizState.fieldErrors.phone;
    } else if (target.name === 'telegramUsername') {
      quizState.form.telegramUsername = target.value;
    } else if (target.name === 'comment') {
      quizState.form.comment = target.value;
      const counter = document.getElementById('quiz-comment-count');
      if (counter) counter.textContent = `${target.value.length} / 300`;
    } else if (target.name === 'honeypot') {
      quizState.form.honeypot = target.value;
    }
  });

  bodyEl.addEventListener('change', (event) => {
    if (event.target.name === 'consent') {
      quizState.form.consent = event.target.checked;
      delete quizState.fieldErrors.consent;
    }
  });

  bodyEl.addEventListener('submit', (event) => {
    if (event.target.id === 'quiz-contact-form') {
      event.preventDefault();
      if (!quizState.submitting) {
        submitLead();
      }
    }
  });

  backBtn.addEventListener('click', goBack);
  closeBtn.addEventListener('click', () => close({ userDismissed: true }));
  contextClearBtn.addEventListener('click', () => {
    resetAnswers();
    goToStep('fork', { pushHistory: false });
  });

  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) {
      close({ userDismissed: true });
    }
  });

  // Keyboard Focus Trap + Escape
  document.addEventListener('keydown', (event) => {
    if (!quizState.isOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close({ userDismissed: true });
      return;
    }
    if (event.key === 'Tab') {
      const focusables = panel.querySelectorAll(
        'button:not([disabled]):not(.is-hidden), [href], input:not([type="hidden"]):not([tabindex="-1"]), textarea, select, [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  // Mobile Bottom-Sheet Swipe Down to Close
  let touchStartY = 0;
  let currentDeltaY = 0;

  sheetHandle?.addEventListener(
    'touchstart',
    (e) => {
      touchStartY = e.touches[0].clientY;
      currentDeltaY = 0;
      panel.style.transition = 'none';
    },
    { passive: true },
  );

  sheetHandle?.addEventListener(
    'touchmove',
    (e) => {
      currentDeltaY = Math.max(0, e.touches[0].clientY - touchStartY);
      panel.style.transform = `translateY(${currentDeltaY}px)`;
    },
    { passive: true },
  );

  sheetHandle?.addEventListener('touchend', () => {
    panel.style.transition = '';
    panel.style.transform = '';
    if (currentDeltaY > 90) {
      close({ userDismissed: true });
    }
  });

  // Gentle Auto-Trigger (4.5s OR 25% scroll) if not previously dismissed in session
  let autoTriggered = false;
  function hasBeenDismissed() {
    try {
      return sessionStorage.getItem(DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  }

  function tryAutoOpen(source) {
    if (autoTriggered || quizState.isOpen || hasBeenDismissed()) return;
    autoTriggered = true;
    openQuizFresh(source);
  }

  if (hasBeenDismissed()) {
    floatingPill?.classList.add('is-visible');
  } else {
    setTimeout(() => tryAutoOpen('auto_timer'), 4500);
    const onScrollTrigger = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      if (scrollable > 0 && window.scrollY / scrollable >= 0.25) {
        window.removeEventListener('scroll', onScrollTrigger);
        tryAutoOpen('auto_scroll_25');
      }
    };
    window.addEventListener('scroll', onScrollTrigger, { passive: true });
  }

  floatingPill?.addEventListener('click', () => {
    if (quizState.currentStep === 'success' || quizState.preselectedMaster || quizState.preselectedService) {
      openQuizFresh('floating_pill');
    } else {
      open({ step: quizState.currentStep || 'fork', source: 'floating_pill' });
    }
  });

  // Expose public helper matching SPEC 6.2
  window.openQuizWithMaster = openQuizWithMaster;

  return {
    state: quizState,
    openQuizFresh,
    openFastBooking,
    openQuizWithMaster,
    openQuizWithService,
    close,
  };
}
