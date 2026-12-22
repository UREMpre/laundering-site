/* The wiki's short loops: each plays only while it is on the screen, and not at all for people who asked for less motion
   (they get the still picture with the player's own controls). */
(function () {
  var loops = document.querySelectorAll('video[data-loop]'); if (!loops.length) return;
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still || !('IntersectionObserver' in window)) { loops.forEach(function (v) { v.controls = true; }); return; }
  var eye = new IntersectionObserver(function (seen) {
    seen.forEach(function (e) {
      if (!e.isIntersecting) { e.target.pause(); return; }
      var p = e.target.play(); if (p) p.catch(function () { e.target.controls = true; });
    });
  }, { threshold: 0.35 });
  loops.forEach(function (v) { eye.observe(v); });
})();
