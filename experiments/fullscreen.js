function setupFullscreen(main, controls, fullscreen, panel) {
  function revealControls(e) {
    if (!fullscreen.classList.contains('active') || !e.isPrimary) return;
    controls.classList.toggle('tucked', e.clientY > 64 && !panel?.open);
  }
  main.addEventListener('pointermove', revealControls);
  main.addEventListener('pointerdown', revealControls);
  function updateFullscreen() {
    const active = document.fullscreenElement === main || main.classList.contains('expanded');
    if (active === fullscreen.classList.contains('active')) return;
    if (panel) panel.open = false;
    if (active) fullscreen.blur();
    controls.classList.toggle('tucked', active);
    fullscreen.classList.toggle('active', active);
    const label = active ? 'Exit fullscreen' : 'Fullscreen';
    fullscreen.title = label + ' (F)';
    fullscreen.setAttribute('aria-label', label);
  }
  document.addEventListener('fullscreenchange', updateFullscreen);
  fullscreen.onclick = async () => {
    if (document.fullscreenElement === main) {
      await document.exitFullscreen();
    } else if (document.fullscreenEnabled && !main.classList.contains('expanded')) {
      // Fill the viewport if the browser declines native fullscreen.
      await main.requestFullscreen().catch(() => main.classList.add('expanded'));
    } else {
      main.classList.toggle('expanded');
    }
    updateFullscreen();
  };

  return updateFullscreen;
}
