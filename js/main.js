// Nav scroll state
const nav = document.getElementById('siteNav');
window.addEventListener('scroll', () => { nav.classList.toggle('scrolled', window.scrollY > 40); }, { passive:true });

// Mobile nav toggle
const navToggle = document.getElementById('navToggle');
const navLinks = document.getElementById('navLinks');
navToggle.addEventListener('click', () => {
  const isOpen = navLinks.classList.toggle('open');
  navToggle.classList.toggle('open', isOpen);
  navToggle.setAttribute('aria-expanded', isOpen);
});
navLinks.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
  navLinks.classList.remove('open');
  navToggle.classList.remove('open');
  navToggle.setAttribute('aria-expanded', false);
}));

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Scroll reveal
const reveals = document.querySelectorAll('.reveal');
const io = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) { entry.target.classList.add('is-visible'); io.unobserve(entry.target); }
  });
}, { threshold: 0.15 });
reveals.forEach(el => io.observe(el));

// ---- Hero image slider ----
const heroSlides = Array.from(document.querySelectorAll('.hero-slide'));
const heroDots = Array.from(document.querySelectorAll('.hero-dot'));
let heroIndex = 0;
let heroTimer;

function showHeroSlide(i){
  heroSlides[heroIndex].classList.remove('active');
  heroDots[heroIndex].classList.remove('active');
  heroIndex = (i + heroSlides.length) % heroSlides.length;
  heroSlides[heroIndex].classList.add('active');
  heroDots[heroIndex].classList.add('active');
  heroSlides[heroIndex].setAttribute('aria-hidden', 'false');
}
function nextHero(){ showHeroSlide(heroIndex + 1); }
function prevHero(){ showHeroSlide(heroIndex - 1); }
function startHeroTimer(){ if (reduceMotion) return; heroTimer = setInterval(nextHero, 6000); }
function resetHeroTimer(){ clearInterval(heroTimer); startHeroTimer(); }

document.getElementById('heroNext').addEventListener('click', () => { nextHero(); resetHeroTimer(); });
document.getElementById('heroPrev').addEventListener('click', () => { prevHero(); resetHeroTimer(); });
heroDots.forEach((dot, i) => dot.addEventListener('click', () => { showHeroSlide(i); resetHeroTimer(); }));
startHeroTimer();

// swipe support for hero
let heroTouchX = null;
const heroEl = document.querySelector('.hero');
heroEl.addEventListener('touchstart', e => { heroTouchX = e.touches[0].clientX; }, { passive:true });
heroEl.addEventListener('touchend', e => {
  if (heroTouchX === null) return;
  const dx = e.changedTouches[0].clientX - heroTouchX;
  if (Math.abs(dx) > 40) { dx < 0 ? nextHero() : prevHero(); resetHeroTimer(); }
  heroTouchX = null;
}, { passive:true });

// ---- Gallery auto-slider ----
const galSlides = Array.from(document.querySelectorAll('.gallery-slide'));
const galDots = Array.from(document.querySelectorAll('.gallery-dot'));
const galCaption = document.getElementById('galCaption');
const galCaptions = [
  { title: 'Where Faith Meets Architecture', body: 'A look at the spaces, texts and traditions that shape a Nibras education.' },
  { title: 'Corridors of Learning', body: 'Every hallway at Nibras is built for quiet focus and unhurried study.' },
  { title: 'Calligraphy in Every Column', body: 'Craftsmanship and scholarship have always moved together in Islamic architecture.' },
  { title: 'Reflections of Devotion', body: 'The discipline of Hifz and Tajweed mirrors the order found in classical design.' },
  { title: 'The Words We Live By', body: 'Tajweed and Tafsir bring students closer to the text, verse by verse.' },
  { title: 'Dusk Over the Minarets', body: 'Five daily prayers mark the rhythm of life on and around our campus.' }
];
let galIndex = 0;
let galTimer;
function showGalSlide(i){
  galSlides[galIndex].classList.remove('active');
  galDots[galIndex].classList.remove('active');
  galIndex = (i + galSlides.length) % galSlides.length;
  galSlides[galIndex].classList.add('active');
  galDots[galIndex].classList.add('active');
  const c = galCaptions[galIndex];
  galCaption.style.opacity = 0;
  setTimeout(() => {
    galCaption.querySelector('h2').textContent = c.title;
    galCaption.querySelector('p').textContent = c.body;
    galCaption.style.opacity = 1;
  }, 250);
}
function nextGal(){ showGalSlide(galIndex + 1); }
function prevGal(){ showGalSlide(galIndex - 1); }
function startGalTimer(){ if (reduceMotion) return; galTimer = setInterval(nextGal, 5000); }
function resetGalTimer(){ clearInterval(galTimer); startGalTimer(); }
document.getElementById('galNext').addEventListener('click', () => { nextGal(); resetGalTimer(); });
document.getElementById('galPrev').addEventListener('click', () => { prevGal(); resetGalTimer(); });
galDots.forEach((dot, i) => dot.addEventListener('click', () => { showGalSlide(i); resetGalTimer(); }));
galCaption.style.transition = 'opacity .25s ease';
startGalTimer();

let galTouchX = null;
const galEl = document.getElementById('gallery');
galEl.addEventListener('touchstart', e => { galTouchX = e.touches[0].clientX; }, { passive:true });
galEl.addEventListener('touchend', e => {
  if (galTouchX === null) return;
  const dx = e.changedTouches[0].clientX - galTouchX;
  if (Math.abs(dx) > 40) { dx < 0 ? nextGal() : prevGal(); resetGalTimer(); }
  galTouchX = null;
}, { passive:true });

// ---- Programs slider ----
const track = document.getElementById('sliderTrack');
const prevBtn = document.getElementById('prevBtn');
const nextBtn = document.getElementById('nextBtn');
const cardGap = 26;
function cardStep(){
  const card = track.querySelector('.program-card');
  return card ? card.getBoundingClientRect().width + cardGap : 320;
}
nextBtn.addEventListener('click', () => track.scrollBy({ left: cardStep(), behavior:'smooth' }));
prevBtn.addEventListener('click', () => track.scrollBy({ left: -cardStep(), behavior:'smooth' }));

let programAutoplay;
function startProgramAutoplay(){
  if (reduceMotion) return;
  programAutoplay = setInterval(() => {
    const atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;
    track.scrollTo({ left: atEnd ? 0 : track.scrollLeft + cardStep(), behavior:'smooth' });
  }, 4200);
}
function stopProgramAutoplay(){ clearInterval(programAutoplay); }
track.addEventListener('mouseenter', stopProgramAutoplay);
track.addEventListener('mouseleave', startProgramAutoplay);
track.addEventListener('focusin', stopProgramAutoplay);
track.addEventListener('focusout', startProgramAutoplay);
startProgramAutoplay();

// FAQ accordion
document.querySelectorAll('.faq-item').forEach(item => {
  const q = item.querySelector('.faq-q');
  const a = item.querySelector('.faq-a');
  q.addEventListener('click', () => {
    const isOpen = item.classList.contains('open');
    document.querySelectorAll('.faq-item.open').forEach(openItem => {
      if (openItem !== item){
        openItem.classList.remove('open');
        openItem.querySelector('.faq-q').setAttribute('aria-expanded','false');
        openItem.querySelector('.faq-a').style.maxHeight = null;
      }
    });
    item.classList.toggle('open', !isOpen);
    q.setAttribute('aria-expanded', String(!isOpen));
    a.style.maxHeight = isOpen ? null : a.scrollHeight + 'px';
  });
});
