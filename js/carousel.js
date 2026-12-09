// =============================================================================
// carousel.js — library-free image carousel (used in the Design Process section)
// =============================================================================
// Markup: a [data-carousel] element holding a .carousel__track of
// .carousel__slide items, plus [data-carousel-prev] / [data-carousel-next]
// buttons, an empty .carousel__dots group and a .carousel__counter.
//
// Sliding itself is plain CSS scroll-snap (styles/carousel.css), so swipes and
// trackpad scrolling already work. This script only adds the buttons, dots,
// "1 / 6" counter and Left/Right arrow keys, and keeps them in sync with
// whichever slide is in view.
// =============================================================================
(() => {
  "use strict";

  function setUpCarousel(root) {
    const track = root.querySelector(".carousel__track");
    const slides = [...root.querySelectorAll(".carousel__slide")];
    const prev = root.querySelector("[data-carousel-prev]");
    const next = root.querySelector("[data-carousel-next]");
    const counter = root.querySelector(".carousel__counter");
    const dotsBox = root.querySelector(".carousel__dots");
    if (!track || !slides.length) return;

    let current = 0;
    // What one item is called in the dots' labels: data-carousel-item="slide".
    const itemName = root.dataset.carouselItem || "sketch";

    // One dot button per slide.
    const dots = slides.map((slide, i) => {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = "carousel__dot";
      dot.setAttribute("aria-label", `Show ${itemName} ${i + 1} of ${slides.length}`);
      dot.addEventListener("click", () => goTo(i));
      dotsBox?.append(dot);
      return dot;
    });

    // Scroll the track (not the page) so slide i fills the view. Every slide
    // is exactly one track-width wide, so slide i starts at i × width.
    function goTo(i) {
      const index = Math.max(0, Math.min(slides.length - 1, i));
      track.scrollTo({ left: index * track.clientWidth, behavior: "smooth" });
    }

    // Reflect slide i in the counter, dots and end-of-list buttons.
    function show(i) {
      current = i;
      if (counter) counter.textContent = `${i + 1} / ${slides.length}`;
      dots.forEach((dot, j) => {
        if (j === i) dot.setAttribute("aria-current", "true");
        else dot.removeAttribute("aria-current");
      });
      if (prev) prev.disabled = i === 0;
      if (next) next.disabled = i === slides.length - 1;
    }

    prev?.addEventListener("click", () => goTo(current - 1));
    next?.addEventListener("click", () => goTo(current + 1));

    root.addEventListener("keydown", event => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        goTo(current - 1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        goTo(current + 1);
      }
    });

    // Whichever slide is mostly visible in the track is the current one,
    // however it got there (buttons, dots, swipe, trackpad).
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) show(slides.indexOf(entry.target));
      });
    }, { root: track, threshold: 0.6 });
    slides.forEach(slide => observer.observe(slide));

    show(0);
  }

  document.querySelectorAll("[data-carousel]").forEach(setUpCarousel);
})();
