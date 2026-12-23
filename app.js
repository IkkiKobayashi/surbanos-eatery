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

// Floating Website Chat Widget (Meta Messenger Platform API Bridge)
(() => {
  const launcher = document.getElementById('chat-launcher');
  const panel = document.getElementById('chat-panel');
  const closeBtn = document.getElementById('chat-close');
  const statusLine = document.getElementById('chat-status-line');
  const branchSelect = document.getElementById('chat-branch');
  const nameInput = document.getElementById('chat-name');
  const messagesBox = document.getElementById('chat-messages');
  const fallbackBox = document.getElementById('chat-fallback');
  const fallbackNote = document.getElementById('chat-fallback-note');
  const chatForm = document.getElementById('chat-form');
  const chatInput = document.getElementById('chat-input');
  const sendBtn = document.getElementById('chat-send-btn');

  if (!launcher || !panel || !chatForm || !chatInput || !messagesBox) return;

  const STORAGE_KEY_SESSION = 'surbano_chat_session';
  const STORAGE_KEY_NAME = 'surbano_chat_name';
  const seenIds = new Set();
  let lastTs = 0;
  let pollTimer = null;
  let bridgeConfigured = false;
  let sessionId = localStorage.getItem(STORAGE_KEY_SESSION) || '';

  if (nameInput) {
    nameInput.value = localStorage.getItem(STORAGE_KEY_NAME) || '';
    nameInput.addEventListener('change', () => {
      localStorage.setItem(STORAGE_KEY_NAME, nameInput.value.trim().slice(0, 40));
    });
  }

  function formatTime(ts) {
    try {
      return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    } catch {
      return '';
    }
  }

  function appendBubble({ id, from, text, ts }) {
    if (id && seenIds.has(id)) return;
    if (id) seenIds.add(id);
    if (typeof ts === 'number' && ts > lastTs) lastTs = ts;

    const bubble = document.createElement('div');
    bubble.className = `chat-bubble ${
      from === 'owner'
        ? 'chat-bubble-owner'
        : from === 'visitor'
          ? 'chat-bubble-visitor'
          : 'chat-bubble-system'
    }`;

    const body = document.createElement('span');
    body.textContent = text;
    bubble.appendChild(body);

    if (ts && from !== 'system') {
      const time = document.createElement('span');
      time.className = 'chat-bubble-time';
      time.textContent = from === 'owner' ? `Surbano's · ${formatTime(ts)}` : formatTime(ts);
      bubble.appendChild(time);
    }

    messagesBox.appendChild(bubble);
    messagesBox.scrollTop = messagesBox.scrollHeight;
  }

  async function refreshStatus() {
    try {
      const res = await fetch('/api/chat/status', { cache: 'no-store' });
      if (!res.ok) throw new Error('status error');
      const data = await res.json();
      bridgeConfigured = Boolean(data.configured);

      if (bridgeConfigured) {
        statusLine.textContent = "Connected to Surbano's Facebook inbox · Replies appear here";
        fallbackBox.hidden = true;
      } else {
        statusLine.textContent = 'Facebook inbox relay pending setup';
        fallbackNote.textContent =
          'Live website-to-Facebook relay is awaiting Meta Page credentials. Message us directly on Messenger for the fastest reply:';
        fallbackBox.hidden = false;
      }
    } catch {
      bridgeConfigured = false;
      statusLine.textContent = 'Direct Messenger available below';
      fallbackNote.textContent =
        'Could not check the live chat relay right now. You can message us directly on Messenger:';
      fallbackBox.hidden = false;
    }
  }

  async function pollMessages() {
    if (!sessionId || panel.hidden) return;
    try {
      const res = await fetch(
        `/api/chat/messages?sessionId=${encodeURIComponent(sessionId)}&after=${lastTs}`,
        { cache: 'no-store' },
      );
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.messages)) {
        data.messages.forEach(appendBubble);
      }
    } catch {
      // Quietly retry on next interval
    }
  }

  function startPolling() {
    stopPolling();
    pollMessages();
    pollTimer = window.setInterval(pollMessages, 4000);
  }

  function stopPolling() {
    if (pollTimer) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function setOpen(open) {
    panel.hidden = !open;
    launcher.setAttribute('aria-expanded', String(open));
    launcher.hidden = open;
    if (open) {
      refreshStatus();
      startPolling();
      chatInput.focus();
    } else {
      stopPolling();
    }
  }

  launcher.addEventListener('click', () => setOpen(true));
  closeBtn?.addEventListener('click', () => setOpen(false));

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) {
      setOpen(false);
    }
  });

  chatForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const message = chatInput.value.trim();
    if (!message) return;

    const branch = branchSelect?.value || 'polangui';
    const name = nameInput?.value.trim() || '';
    if (name) {
      localStorage.setItem(STORAGE_KEY_NAME, name.slice(0, 40));
    }

    sendBtn.disabled = true;
    chatInput.disabled = true;

    try {
      const res = await fetch('/api/chat/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: sessionId || undefined,
          branch,
          name,
          message,
        }),
      });
      const data = await res.json();

      if (data.sessionId) {
        sessionId = data.sessionId;
        localStorage.setItem(STORAGE_KEY_SESSION, sessionId);
      }

      if (data.entry) {
        appendBubble(data.entry);
      }

      if (res.ok && data.delivered) {
        chatInput.value = '';
        fallbackBox.hidden = true;
      } else if (data.reason === 'not_configured') {
        chatInput.value = '';
        fallbackNote.textContent =
          'Your message was saved for this session, but the Meta Facebook Page connection is not active yet. Use Messenger below so the owner sees it right away:';
        fallbackBox.hidden = false;
      } else {
        appendBubble({
          from: 'system',
          text: data.error || 'Could not send right now. Please try the Messenger links below.',
        });
        fallbackBox.hidden = false;
      }
    } catch {
      appendBubble({
        from: 'system',
        text: 'Network error while sending. You can use the Messenger links below.',
      });
      fallbackBox.hidden = false;
    } finally {
      sendBtn.disabled = false;
      chatInput.disabled = false;
      chatInput.focus();
    }
  });
})();
