import {
  CATEGORIES,
  FAQ_ITEMS,
  MASTERS,
  PORTFOLIO_ITEMS,
  REVIEWS,
  SERVICES,
} from './data.js';
import { createQuizEngine } from './quiz.js';

const ARROW_SVG = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 8H13M13 8L9 4M13 8L9 12" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const PLUS_SVG = `<svg class="faq-icon" width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M9 3.5V14.5M3.5 9H14.5" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/></svg>`;

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

document.addEventListener('DOMContentLoaded', () => {
  const quiz = createQuizEngine();

  // ------------------------------------------------------------------------
  // 1. Sticky Header & Mobile Sticky Bottom Bar
  // ------------------------------------------------------------------------
  const header = document.getElementById('site-header');
  const hero = document.getElementById('hero');
  const mobileStickyBar = document.getElementById('mobile-sticky-bar');

  const onScroll = () => {
    const y = window.scrollY;
    header?.classList.toggle('is-scrolled', y > 24);
    if (mobileStickyBar) {
      const heroActions = hero?.querySelector('.hero-actions');
      const threshold = heroActions
        ? heroActions.getBoundingClientRect().bottom + y
        : 480;
      mobileStickyBar.classList.toggle('is-visible', y > threshold);
    }
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // ------------------------------------------------------------------------
  // 2. Mobile Navigation Menu
  // ------------------------------------------------------------------------
  const menuOpenBtn = document.getElementById('menu-open-btn');
  const menuCloseBtn = document.getElementById('menu-close-btn');
  const mobileMenu = document.getElementById('mobile-menu');

  const toggleMobileMenu = (open) => {
    mobileMenu?.classList.toggle('is-open', open);
    mobileMenu?.setAttribute('aria-hidden', String(!open));
    menuOpenBtn?.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('no-scroll', open);
  };

  menuOpenBtn?.addEventListener('click', () => toggleMobileMenu(true));
  menuCloseBtn?.addEventListener('click', () => toggleMobileMenu(false));
  mobileMenu?.querySelectorAll('a, [data-quiz-trigger]').forEach((el) => {
    el.addEventListener('click', () => toggleMobileMenu(false));
  });

  // ------------------------------------------------------------------------
  // 3. Global Quiz Trigger Buttons (Progressive Enhancement over Telegram fallback)
  // ------------------------------------------------------------------------
  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-quiz-trigger]');
    if (!trigger) return;
    event.preventDefault();
    const mode = trigger.dataset.quizTrigger;
    if (mode === 'fast') {
      quiz.openFastBooking('hero_fast_cta');
    } else if (mode === 'service') {
      quiz.openQuizWithService(
        trigger.dataset.categoryId || 'hair',
        trigger.dataset.serviceName || '',
        trigger.dataset.masterName || '',
      );
    } else if (mode === 'master') {
      quiz.openQuizWithMaster(
        trigger.dataset.masterName || '',
        trigger.dataset.categoryId || 'hair',
      );
    } else {
      quiz.openQuizFresh(trigger.dataset.source || 'cta');
    }
  });

  // ------------------------------------------------------------------------
  // 4. Editorial Services Menu (Tabs + Interactive Service Rows)
  // ------------------------------------------------------------------------
  const serviceTabsEl = document.getElementById('service-tabs');
  const serviceListEl = document.getElementById('service-list');
  let activeServiceCategory = 'hair';

  function renderServices(categoryId) {
    activeServiceCategory = categoryId;
    const list = SERVICES[categoryId] || [];

    serviceTabsEl?.querySelectorAll('.service-tab').forEach((tab) => {
      const isActive = tab.dataset.categoryId === categoryId;
      tab.classList.toggle('is-active', isActive);
      tab.setAttribute('aria-selected', String(isActive));
    });

    if (!serviceListEl) return;
    serviceListEl.innerHTML = list
      .map(
        (srv) => `
          <button
            type="button"
            class="service-row"
            data-quiz-trigger="service"
            data-category-id="${escapeHtml(categoryId)}"
            data-service-name="${escapeHtml(srv.name)}"
          >
            <span class="service-row__info">
              <span class="service-row__title">${escapeHtml(srv.name)}</span>
              <span class="service-row__desc">${escapeHtml(srv.description)}</span>
            </span>
            <span class="service-row__right">
              <span class="service-row__meta tabular">
                <span class="service-row__price">${escapeHtml(srv.price)}</span>
                <span class="service-row__duration">${escapeHtml(srv.duration)}</span>
              </span>
              <span class="service-row__arrow" aria-hidden="true">Записаться ${ARROW_SVG}</span>
            </span>
          </button>
        `,
      )
      .join('');
  }

  if (serviceTabsEl) {
    serviceTabsEl.innerHTML = CATEGORIES.map(
      (cat, idx) => `
        <button
          type="button"
          role="tab"
          class="service-tab ${idx === 0 ? 'is-active' : ''}"
          aria-selected="${idx === 0 ? 'true' : 'false'}"
          data-category-id="${cat.id}"
        >
          ${escapeHtml(cat.label)}
        </button>
      `,
    ).join('');

    serviceTabsEl.addEventListener('click', (event) => {
      const tab = event.target.closest('.service-tab');
      if (!tab) return;
      renderServices(tab.dataset.categoryId);
    });
  }
  renderServices(activeServiceCategory);

  // ------------------------------------------------------------------------
  // 5. Masters Editorial Grid
  // ------------------------------------------------------------------------
  const mastersGridEl = document.getElementById('masters-grid');
  if (mastersGridEl) {
    mastersGridEl.innerHTML = MASTERS.map(
      (m) => `
        <article class="master-card">
          <div class="master-card__media">
            <img
              class="editorial-photo"
              src="${m.image}"
              alt="${escapeHtml(m.name)} — ${escapeHtml(m.role)}"
              width="720"
              height="960"
              loading="lazy"
            >
            <span class="master-card__grade">${escapeHtml(m.grade)}</span>
          </div>
          <div class="master-card__body">
            <div class="master-card__top">
              <h3 class="master-card__name">${escapeHtml(m.name)}</h3>
              <span class="master-card__rating tabular" aria-label="Рейтинг ${m.rating} из 5">★ ${m.rating}</span>
            </div>
            <span class="master-card__exp">${escapeHtml(m.role)} • ${escapeHtml(m.experience)}</span>
            <p class="master-card__spec">${escapeHtml(m.specialization)}</p>
            <button
              type="button"
              class="text-link master-card__cta"
              data-quiz-trigger="master"
              data-master-name="${escapeHtml(m.name)}"
              data-category-id="${escapeHtml(m.categoryId)}"
            >
              Записаться к мастеру ${ARROW_SVG}
            </button>
          </div>
        </article>
      `,
    ).join('');
  }

  // ------------------------------------------------------------------------
  // 6. Interactive Before / After Slider
  // ------------------------------------------------------------------------
  const baSlider = document.getElementById('ba-slider');
  const baRange = document.getElementById('ba-range');

  if (baSlider && baRange) {
    const updatePosition = (pct) => {
      const clamped = Math.max(5, Math.min(95, Number(pct)));
      baSlider.style.setProperty('--ba-pos', `${clamped}%`);
      baRange.value = String(clamped);
    };

    baRange.addEventListener('input', (e) => updatePosition(e.target.value));
    updatePosition(52);
  }

  // ------------------------------------------------------------------------
  // 7. Portfolio Filter + Lazy WebP Grid + Lightbox
  // ------------------------------------------------------------------------
  const portfolioFiltersEl = document.getElementById('portfolio-filters');
  const portfolioGridEl = document.getElementById('portfolio-grid');
  const portfolioMoreBtn = document.getElementById('portfolio-more-btn');
  const lightboxEl = document.getElementById('portfolio-lightbox');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxCategory = document.getElementById('lightbox-category');
  const lightboxTitle = document.getElementById('lightbox-title');
  const lightboxMeta = document.getElementById('lightbox-meta');
  const lightboxDesc = document.getElementById('lightbox-desc');
  const lightboxCta = document.getElementById('lightbox-cta');
  const lightboxClose = document.getElementById('lightbox-close');

  let activePortfolioFilter = 'all';
  let showAllMobilePortfolio = false;
  let activeLightboxItem = null;

  function renderPortfolio() {
    if (!portfolioGridEl) return;
    const filtered =
      activePortfolioFilter === 'all'
        ? PORTFOLIO_ITEMS
        : PORTFOLIO_ITEMS.filter((item) => item.categoryId === activePortfolioFilter);

    portfolioGridEl.innerHTML = filtered
      .map((item, index) => {
        const hideOnMobile = !showAllMobilePortfolio && index >= 2;
        return `
          <button
            type="button"
            class="portfolio-card ${hideOnMobile ? 'is-hidden-mobile' : ''}"
            data-portfolio-id="${item.id}"
            aria-label="Открыть работу: ${escapeHtml(item.title)}"
          >
            <span class="portfolio-card__media">
              <img
                class="editorial-photo"
                src="${item.image}"
                alt="${escapeHtml(item.title)} — ${escapeHtml(item.masterName)}"
                width="${item.width}"
                height="${item.height}"
                loading="lazy"
              >
              <span class="portfolio-card__veil">Смотреть детали →</span>
            </span>
            <span class="portfolio-card__caption tabular">
              <span class="portfolio-card__title">${escapeHtml(item.title)}</span><br>
              Мастер: ${escapeHtml(item.masterName)} • ${escapeHtml(item.duration)}
            </span>
          </button>
        `;
      })
      .join('');

    if (portfolioMoreBtn) {
      portfolioMoreBtn.hidden = showAllMobilePortfolio || filtered.length <= 2;
    }
  }

  portfolioFiltersEl?.addEventListener('click', (event) => {
    const pill = event.target.closest('.filter-pill');
    if (!pill) return;
    activePortfolioFilter = pill.dataset.filter;
    showAllMobilePortfolio = false;
    portfolioFiltersEl.querySelectorAll('.filter-pill').forEach((p) => {
      p.classList.toggle('is-active', p === pill);
    });
    renderPortfolio();
  });

  portfolioMoreBtn?.addEventListener('click', () => {
    showAllMobilePortfolio = true;
    renderPortfolio();
  });

  function openLightbox(item) {
    activeLightboxItem = item;
    if (!lightboxEl) return;
    lightboxImg.src = item.image;
    lightboxImg.alt = item.title;
    lightboxCategory.textContent = item.categoryLabel;
    lightboxTitle.textContent = item.title;
    lightboxMeta.textContent = `Мастер: ${item.masterName} • ${item.duration}`;
    lightboxDesc.textContent = item.description;
    lightboxEl.classList.add('is-open');
    lightboxEl.setAttribute('aria-hidden', 'false');
    document.body.classList.add('no-scroll');
    lightboxClose?.focus();
  }

  function closeLightbox() {
    lightboxEl?.classList.remove('is-open');
    lightboxEl?.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('no-scroll');
  }

  portfolioGridEl?.addEventListener('click', (event) => {
    const card = event.target.closest('[data-portfolio-id]');
    if (!card) return;
    const item = PORTFOLIO_ITEMS.find((p) => p.id === card.dataset.portfolioId);
    if (item) openLightbox(item);
  });

  lightboxClose?.addEventListener('click', closeLightbox);
  lightboxEl?.addEventListener('click', (e) => {
    if (e.target === lightboxEl) closeLightbox();
  });
  lightboxCta?.addEventListener('click', () => {
    if (!activeLightboxItem) return;
    const item = activeLightboxItem;
    closeLightbox();
    quiz.openQuizWithService(item.categoryId, item.serviceName, item.masterName);
  });

  renderPortfolio();

  // ------------------------------------------------------------------------
  // 8. Reviews & FAQ Accordion
  // ------------------------------------------------------------------------
  const reviewsGridEl = document.getElementById('reviews-grid');
  if (reviewsGridEl) {
    reviewsGridEl.innerHTML = REVIEWS.map(
      (rev) => `
        <article class="review-card">
          <p class="review-card__quote">«${escapeHtml(rev.text)}»</p>
          <div class="review-card__meta">
            <span class="review-card__author">${escapeHtml(rev.author)}</span>
            <span>${escapeHtml(rev.service)} • Мастер: ${escapeHtml(rev.master)}</span>
            <span class="review-card__source">${escapeHtml(rev.source)}</span>
          </div>
        </article>
      `,
    ).join('');
  }

  const faqListEl = document.getElementById('faq-list');
  if (faqListEl) {
    faqListEl.innerHTML = FAQ_ITEMS.map(
      (item, idx) => `
        <div class="faq-item">
          <button
            type="button"
            class="faq-trigger"
            aria-expanded="${idx === 0 ? 'true' : 'false'}"
            aria-controls="faq-panel-${idx}"
          >
            <span>${escapeHtml(item.question)}</span>
            ${PLUS_SVG}
          </button>
          <div id="faq-panel-${idx}" class="faq-panel" ${idx === 0 ? 'style="max-height: 280px;"' : ''}>
            <div class="faq-panel__inner">${escapeHtml(item.answer)}</div>
          </div>
        </div>
      `,
    ).join('');

    faqListEl.addEventListener('click', (event) => {
      const trigger = event.target.closest('.faq-trigger');
      if (!trigger) return;
      const expanded = trigger.getAttribute('aria-expanded') === 'true';
      const panel = document.getElementById(trigger.getAttribute('aria-controls'));
      trigger.setAttribute('aria-expanded', String(!expanded));
      if (panel) {
        panel.style.maxHeight = expanded ? '0px' : `${panel.scrollHeight}px`;
      }
    });
  }

  // ------------------------------------------------------------------------
  // 9. Privacy Policy Modal
  // ------------------------------------------------------------------------
  const privacyModal = document.getElementById('privacy-modal');
  const privacyClose = document.getElementById('privacy-close');

  function openPrivacy(e) {
    e?.preventDefault();
    privacyModal?.classList.add('is-open');
    privacyModal?.setAttribute('aria-hidden', 'false');
    privacyClose?.focus();
  }

  function closePrivacy() {
    privacyModal?.classList.remove('is-open');
    privacyModal?.setAttribute('aria-hidden', 'true');
  }

  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-open-privacy]')) {
      openPrivacy(event);
    }
  });
  privacyClose?.addEventListener('click', closePrivacy);
  privacyModal?.addEventListener('click', (e) => {
    if (e.target === privacyModal) closePrivacy();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (lightboxEl?.classList.contains('is-open')) closeLightbox();
      if (privacyModal?.classList.contains('is-open')) closePrivacy();
      if (mobileMenu?.classList.contains('is-open')) toggleMobileMenu(false);
    }
  });
});
