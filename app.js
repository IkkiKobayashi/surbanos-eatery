// Menu category filtering
const filterButtons = document.querySelectorAll('.filter-btn');
const menuGroups = document.querySelectorAll('.menu-group');

filterButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const selected = btn.dataset.filter;
    filterButtons.forEach((b) => {
      const active = b === btn;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });

    menuGroups.forEach((group) => {
      const match = selected === 'all' || group.dataset.category === selected;
      group.hidden = !match;
    });
  });
});

// Party bilao size column highlighter
const sizeButtons = document.querySelectorAll('.size-btn');
const bilaoTable = document.querySelector('.bilao-table');

sizeButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const size = btn.dataset.size || 'medium';
    sizeButtons.forEach((b) => {
      const active = b === btn;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    if (bilaoTable) {
      bilaoTable.setAttribute('data-highlight', size);
    }
  });
});

// Pre-order Messenger message copier (inline feedback, no browser alert)
const orderForm = document.getElementById('order-form');
const copyStatus = document.getElementById('copy-status');

if (orderForm && copyStatus) {
  orderForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const branch = document.getElementById('order-branch')?.value || "Surbano's Eatery";
    const item = (document.getElementById('order-item')?.value || '').trim();
    const when = (document.getElementById('order-when')?.value || '').trim();

    if (!item) {
      copyStatus.textContent = 'Write what you would like to order first.';
      return;
    }

    const lines = [
      `Hi ${branch}! I would like to place an order:`,
      `• Order: ${item}`,
      when ? `• Pickup / schedule: ${when}` : '• Pickup / schedule: Please confirm availability',
      'Salamat!',
    ];
    const message = lines.join('\n');

    try {
      await navigator.clipboard.writeText(message);
      copyStatus.textContent =
        'Message copied. Tap a Facebook page button to paste and send your order.';
    } catch {
      copyStatus.textContent = message;
    }
  });
}
