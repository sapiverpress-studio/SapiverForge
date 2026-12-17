(() => {
  const badge = document.getElementById('shop-sales');
  if (!badge) return;
  fetch('/api/shop-sales', {credentials:'omit', signal:AbortSignal.timeout(6000)})
    .then(r => r.ok ? r.json() : null)
    .then(data => {
      const sold = data?.sold;
      if (!Number.isSafeInteger(sold) || sold < 1) return;
      badge.querySelector('[data-shop-sales]').textContent =
        new Intl.NumberFormat('en-GB').format(sold) + (sold === 1 ? ' pack sold' : ' packs sold');
      badge.hidden = false;
    }).catch(() => {});
})();