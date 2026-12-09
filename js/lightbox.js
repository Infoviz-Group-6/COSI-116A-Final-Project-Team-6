// =============================================================================
// lightbox.js — library-free image viewer for the write-up figures
// =============================================================================
// Clicking a walkthrough screenshot, presentation slide or design sketch opens
// the full-size image over the page in a native <dialog>. Close it with the ×
// button, Esc, or a click on the dark backdrop. Each image is still a normal
// link to the file, so Ctrl/Cmd-click (or no JavaScript) opens it directly.
// =============================================================================
(() => {
  "use strict";

  const LINKS = ".walkthrough-figure a, .carousel__slide figure a";

  const dialog = document.createElement("dialog");
  dialog.className = "lightbox";
  dialog.setAttribute("aria-label", "Enlarged image");

  const close = document.createElement("button");
  close.type = "button";
  close.className = "lightbox__close";
  close.setAttribute("aria-label", "Close image");
  close.textContent = "×"; // ×

  const figure = document.createElement("figure");
  figure.className = "lightbox__figure";
  const img = document.createElement("img");
  img.className = "lightbox__image";
  const caption = document.createElement("figcaption");
  caption.className = "lightbox__caption";
  figure.append(img, caption);

  dialog.append(close, figure);
  document.body.append(dialog);

  let opener = null;

  document.addEventListener("click", event => {
    const link = event.target.closest(LINKS);
    // Leave modified and non-primary clicks alone so "open in new tab" works.
    if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();

    const thumb = link.querySelector("img");
    const figcaption = link.closest("figure")?.querySelector("figcaption");
    img.src = link.href;
    img.alt = thumb?.alt || "";
    caption.textContent = figcaption?.textContent.trim() || "";
    caption.hidden = !caption.textContent;
    opener = link;
    dialog.showModal();
    close.focus();
  });

  close.addEventListener("click", () => dialog.close());

  // The dialog fills the viewport; a click that lands on it directly (not on
  // the image, caption or button) is a click on the backdrop.
  dialog.addEventListener("click", event => {
    if (event.target === dialog || event.target === figure) dialog.close();
  });

  dialog.addEventListener("close", () => {
    img.removeAttribute("src");
    opener?.focus({ preventScroll: true });
    opener = null;
  });
})();
