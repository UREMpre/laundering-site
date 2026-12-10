/* The bar at the top: Get goes where the page's own download button (#get) goes, and turns mint while that button is out of
   sight; More closes on a press anywhere else, on Escape, and once a link in it is taken. */
(function () {
  var bar = document.querySelector('.site-top'); if (!bar) return;
  var get = bar.querySelector('.site-get'), more = bar.querySelector('.site-more'), cta = document.getElementById('get');
  if (cta && cta.href) get.href = cta.href;
  if (cta && 'IntersectionObserver' in window) new IntersectionObserver(function (es) {
    get.classList.toggle('lit', !es[0].isIntersecting && es[0].boundingClientRect.top < 60);
  }, { rootMargin: '-56px 0px 0px' }).observe(cta);
  document.addEventListener('click', function (e) { if (!more.contains(e.target) || e.target.closest('.site-menu a')) more.open = false; });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && more.open) { more.open = false; more.querySelector('summary').focus(); } });
})();
