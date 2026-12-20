// Tidslinje, ordliste og ressurser i arveveiviseren: kobler på knappene. Innholdet og HTML-en står i sections.js.
// På /veiviser ligger HTML-en ferdig i siden fra byggesteget (src/seo/veiviserHost.js); i rammen
// (/arveveiviser/ramme.html, brukt fra et bo) fylles den inn her. Lastes som modul før /arveveiviser/ui.js.
// Ligger i egen fil fordi innholdsreglene (CSP i vercel.json) ikke tillater skript direkte i HTML-en.
import { pageSections } from './sections.js';

// Engelsk (?lang=en, sendes av appen bare når den engelske veiviseren er slått på): innholdet har *_en-felter som
// brukes i stedet for de norske. Norsk er standard og den gjeldende versjonen.
const EN = new URLSearchParams(window.location.search).get('lang') === 'en';
const { T, GS_QUESTIONS, GS_OPTION_EN, gsRenderIntro, gsVerdict, gsRenderResult, timelineHtml, glossaryHtml, resourcesHtml, bylineHtml, ctaLinkHtml } = pageSections(EN);
// Appen rundt veiviseren: GuidePage i rammen over (iframe), eller i samme vindu på /veiviser (data-veiviser-host)
const HOST = window.parent !== window ? window.parent : (document.querySelector('[data-veiviser-host]') ? window : null);

function setupGravferdCheck(container){
  let step = 0;
  const answers = {};
  function renderQuestion(){
    const q = GS_QUESTIONS[step];
    const text = typeof q.text === 'function' ? q.text(answers) : q.text;
    container.innerHTML = '<div class="gs-quiz"><div class="gs-progress">' + T('Spørsmål ', 'Question ') + (step + 1) + T(' av ', ' of ') + GS_QUESTIONS.length + '</div><div class="gs-question">' + text + '</div><div class="gs-options">' + q.options.map(o => '<button type="button" class="gs-option-btn" data-answer="' + o + '">' + T(o, GS_OPTION_EN[o]) + '</button>').join('') + '</div></div>';
    container.querySelectorAll('.gs-option-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        answers[q.key] = btn.dataset.answer;
        if(q.endIf && q.endIf(answers)){ container.innerHTML = gsRenderResult(gsVerdict(answers)); wireReset(); return; }
        step++;
        if(step >= GS_QUESTIONS.length){ container.innerHTML = gsRenderResult(gsVerdict(answers)); wireReset(); } else { renderQuestion(); }
      });
    });
  }
  function wireReset(){
    const resetBtn = container.querySelector('[data-gs="reset"]');
    if(resetBtn){ resetBtn.addEventListener('click', () => { step = 0; Object.keys(answers).forEach(k => delete answers[k]); container.innerHTML = gsRenderIntro(); wireStart(); }); }
  }
  function wireStart(){
    const startBtn = container.querySelector('[data-gs="start"]');
    if(startBtn){ startBtn.addEventListener('click', renderQuestion); }
  }
  container.innerHTML = gsRenderIntro();
  wireStart();
}

// Fyller en beholder hvis den er tom (i rammen); på /veiviser står HTML-en der allerede fra byggesteget
const fillOnce = (id, html) => { const el = document.getElementById(id); if (el && !el.children.length) el.innerHTML = html(); return el; };
fillOnce('bylineWrap', bylineHtml);

const timelineWrap = document.getElementById('timelineWrap');
if (!timelineWrap.children.length) timelineWrap.innerHTML = timelineHtml();
timelineWrap.querySelectorAll('.phase').forEach(el => {
  const head = el.querySelector('.phase-head');
  head.addEventListener('click', () => {
    const willOpen = !el.classList.contains('open');
    el.classList.toggle('open', willOpen);
    head.setAttribute('aria-expanded', String(willOpen));
  });
  el.querySelectorAll('.item-row').forEach(btn => {
    btn.addEventListener('click', () => {
      const li = btn.closest('li');
      const willOpen = !li.classList.contains('info-open');
      li.classList.toggle('info-open', willOpen);
      btn.setAttribute('aria-expanded', String(willOpen));
    });
  });
});
setupGravferdCheck(document.getElementById('gsCheck'));
// En adresse med #fase-3 åpner fasen den peker til (nettleseren ruller dit selv)
const openFromHash = () => {
  const phase = /^#fase-[1-5]$/.test(window.location.hash) && document.getElementById(window.location.hash.slice(1));
  if (phase && !phase.classList.contains('open')) phase.querySelector('.phase-head').click();
};
openFromHash();
window.addEventListener('hashchange', openFromHash);

const glossaryWrap = document.getElementById('glossaryWrap');
if (!glossaryWrap.children.length) glossaryWrap.innerHTML = glossaryHtml();
const closeTerms = () => glossaryWrap.querySelectorAll('.term.open').forEach(t => { t.classList.remove('open'); t.querySelector('.term-btn').setAttribute('aria-expanded', 'false'); });
glossaryWrap.querySelectorAll('.term').forEach(wrap => {
  wrap.querySelector('.term-btn').addEventListener('click', () => {
    const isOpen = wrap.classList.contains('open');
    closeTerms();
    wrap.classList.toggle('open', !isOpen);
    wrap.querySelector('.term-btn').setAttribute('aria-expanded', String(!isOpen));
  });
});
document.addEventListener('click', (e) => {
  if(!e.target.closest('.term')) closeTerms();
});

const resourcesWrap = document.getElementById('resourcesWrap');
if (!resourcesWrap.children.length) resourcesWrap.innerHTML = resourcesHtml();

// Nederst: fra et bo fører knappen tilbake til boet (appen rundt tar seg av navigeringen). Utenfor et bo (?back=home) er
// det en lenke til «Slik fungerer det»; på /veiviser står den ferdig i HTML-en (src/seo/veiviserHost.js).
const ctaParams = new URLSearchParams(window.location.search);
if(ctaParams.get('back') === 'home') document.getElementById('ctaBtn').outerHTML = ctaLinkHtml();
const ctaBtn = document.getElementById('ctaBtn');
if(ctaBtn.tagName === 'BUTTON') ctaBtn.addEventListener('click', () => {
  if(HOST) HOST.postMessage({ type: 'veiviser-back' }, window.location.origin);
  else window.history.back();
});
