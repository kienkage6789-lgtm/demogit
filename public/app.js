document.addEventListener('DOMContentLoaded', () => {
  // DOM Elements
  const btnAddAccount = document.getElementById('btn-add-account');
  const btnAddAccountPlaceholder = document.getElementById('btn-add-account-placeholder');
  const addAccountModal = document.getElementById('add-account-modal');
  const modalCloseBtn = document.getElementById('modal-close-btn');
  const modalCancelBtn = document.getElementById('modal-cancel-btn');
  const addAccountForm = document.getElementById('add-account-form');
  const submitSpinner = document.getElementById('submit-spinner');
  const modalSubmitBtn = document.getElementById('modal-submit-btn');
  const modalError = document.getElementById('modal-error');
  const noAccountsMsg = document.getElementById('no-accounts-msg');
  const accountsGrid = document.getElementById('accounts-grid');

  // Edit Modal Elements
  const editAccountModal = document.getElementById('edit-account-modal');
  const editModalCloseBtn = document.getElementById('edit-modal-close-btn');
  const editModalCancelBtn = document.getElementById('edit-modal-cancel-btn');
  const editAccountForm = document.getElementById('edit-account-form');
  const editSubmitSpinner = document.getElementById('edit-submit-spinner');
  const editModalSubmitBtn = document.getElementById('edit-modal-submit-btn');
  const editModalError = document.getElementById('edit-modal-error');

  // Local state for active tabs per account
  const activeTabs = {}; // line_uid -> tab_id

  // Open Add Account modal
  function openModal() {
    addAccountModal.classList.add('open');
    modalError.textContent = '';
    addAccountForm.reset();
  }

  // Close Add Account modal
  function closeModal() {
    addAccountModal.classList.remove('open');
  }

  // Close Edit Account modal
  function closeEditModal() {
    editAccountModal.classList.remove('open');
  }

  btnAddAccount.addEventListener('click', openModal);
  btnAddAccountPlaceholder.addEventListener('click', openModal);
  modalCloseBtn.addEventListener('click', closeModal);
  modalCancelBtn.addEventListener('click', closeModal);

  if (editModalCloseBtn) editModalCloseBtn.addEventListener('click', closeEditModal);
  if (editModalCancelBtn) editModalCancelBtn.addEventListener('click', closeEditModal);

  // Close modal when clicking outside
  window.addEventListener('click', (e) => {
    if (e.target === addAccountModal) closeModal();
    if (e.target === editAccountModal) closeEditModal();
  });

  // Add Account form submission
  addAccountForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    modalError.textContent = '';
    submitSpinner.classList.add('active');
    modalSubmitBtn.disabled = true;

    const payload = {
      name: document.getElementById('acc-name').value.trim(),
      line_uid: document.getElementById('acc-uid').value.trim(),
      session_token: document.getElementById('acc-token').value.trim()
    };

    try {
      const response = await fetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await response.json();
      
      if (response.ok && data.success) {
        closeModal();
        fetchAccounts();
      } else {
        modalError.textContent = data.error || 'Có lỗi xảy ra khi thêm tài khoản';
      }
    } catch (err) {
      modalError.textContent = 'Không thể kết nối đến server quản lý';
    } finally {
      submitSpinner.classList.remove('active');
      modalSubmitBtn.disabled = false;
    }
  });

  // Edit Account form submission
  editAccountForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    editModalError.textContent = '';
    editSubmitSpinner.classList.add('active');
    editModalSubmitBtn.disabled = true;

    const uid = document.getElementById('edit-acc-uid').value;
    const name = document.getElementById('edit-acc-name').value.trim();
    const token = document.getElementById('edit-acc-token').value.trim();

    const payload = { name };
    if (token) {
      payload.session_token = token;
    }

    try {
      const response = await fetch(`/api/accounts/${uid}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await response.json();
      
      if (response.ok && data.success) {
        closeEditModal();
        fetchAccounts();
      } else {
        editModalError.textContent = data.error || 'Có lỗi xảy ra khi cập nhật tài khoản';
      }
    } catch (err) {
      editModalError.textContent = 'Không thể kết nối đến server quản lý';
    } finally {
      editSubmitSpinner.classList.remove('active');
      editModalSubmitBtn.disabled = false;
    }
  });

  // Fetch all accounts
  async function fetchAccounts() {
    try {
      const response = await fetch('/api/accounts');
      const accounts = await response.json();
      renderAccounts(accounts);
    } catch (err) {
      console.error('Error fetching accounts:', err);
    }
  }

  // Render accounts list
  function renderAccounts(accounts) {
    if (accounts.length === 0) {
      noAccountsMsg.style.display = 'block';
      accountsGrid.style.display = 'none';
      return;
    }

    noAccountsMsg.style.display = 'none';
    accountsGrid.style.display = 'grid';

    accounts.forEach(acc => {
      // Set default tab if not set
      if (!activeTabs[acc.line_uid]) {
        activeTabs[acc.line_uid] = 'core';
      }
      
      let card = document.getElementById(`card-${acc.line_uid}`);
      if (!card) {
        // Create new card skeleton
        card = document.createElement('div');
        card.id = `card-${acc.line_uid}`;
        card.className = `account-card ${acc.status}`;
        accountsGrid.appendChild(card);
        buildCardSkeleton(card, acc);
      }
      
      // Update values
      updateCard(acc);
    });

    // Remove cards for deleted accounts
    const cardElements = accountsGrid.querySelectorAll('.account-card');
    cardElements.forEach(cardEl => {
      const uid = cardEl.id.replace('card-', '');
      if (!accounts.some(acc => acc.line_uid === uid)) {
        cardEl.remove();
        delete activeTabs[uid];
      }
    });
  }

  // Build the skeleton structure for the card
  function buildCardSkeleton(cardEl, acc) {
    cardEl.innerHTML = `
      <div class="card-header">
        <div class="acc-info">
          <div class="acc-name-wrapper">
            <span class="acc-name" id="name-${acc.line_uid}">${acc.name}</span>
            <span class="badge badge-${acc.status}" id="status-badge-${acc.line_uid}">${acc.status}</span>
          </div>
          <span class="acc-lv" id="lv-txt-${acc.line_uid}">Lv. --</span>
        </div>
        <div style="display: flex; gap: 6px;">
          <button class="btn btn-secondary" style="padding:6px 12px; font-size:0.85rem;" onclick="openEditTokenModal('${acc.line_uid}')">Sửa</button>
          <button class="btn btn-danger" style="padding:6px 12px; font-size:0.85rem;" onclick="deleteAccount('${acc.line_uid}')">Xóa</button>
        </div>
      </div>

      <div class="card-vitals">
        <div class="vital-row">
          <span class="vital-label">❤️ HP</span>
          <div class="bar-container">
            <div class="bar-fill bar-hp" id="hp-bar-${acc.line_uid}" style="width: 0%"></div>
            <div class="bar-text" id="hp-txt-${acc.line_uid}">-- / --</div>
          </div>
        </div>
        <div class="vital-row">
          <span class="vital-label">🛡️ Giáp</span>
          <div class="bar-container">
            <div class="bar-fill bar-armor" id="armor-bar-${acc.line_uid}" style="width: 0%"></div>
            <div class="bar-text" id="armor-txt-${acc.line_uid}">-- / --</div>
          </div>
        </div>
      </div>

      <div class="card-resources">
        <div class="resource-item" title="Vàng (Gold)">
          <span class="res-icon">💰</span>
          <span class="res-val" id="res-gold-${acc.line_uid}">--</span>
        </div>
        <div class="resource-item" title="Gỗ (Wood)">
          <span class="res-icon">🪵</span>
          <span class="res-val" id="res-wood-${acc.line_uid}">--</span>
        </div>
        <div class="resource-item" title="Đá (Stone)">
          <span class="res-icon">🪨</span>
          <span class="res-val" id="res-stone-${acc.line_uid}">--</span>
        </div>
        <div class="resource-item" title="Sắt (Iron)">
          <span class="res-icon">⚙️</span>
          <span class="res-val" id="res-iron-${acc.line_uid}">--</span>
        </div>
        <div class="resource-item" title="Đồng (Copper)">
          <span class="res-icon">🟫</span>
          <span class="res-val" id="res-copper-${acc.line_uid}">--</span>
        </div>
        <div class="resource-item" title="Thảo dược (Herb)">
          <span class="res-icon">🌿</span>
          <span class="res-val" id="res-herb-${acc.line_uid}">--</span>
        </div>
      </div>

      <div class="card-actions-strip">
        <button class="btn btn-open-game" onclick="openGameLink('${acc.line_uid}', '${acc.session_token}')">
          🎮 Mở Trực Tiếp Client Game
        </button>
      </div>

      <div class="card-tabs-nav">
        <button class="tab-link active" id="tab-btn-core-${acc.line_uid}" onclick="switchTab('${acc.line_uid}', 'core')">Cơ Bản</button>
        <button class="tab-link" id="tab-btn-skills-${acc.line_uid}" onclick="switchTab('${acc.line_uid}', 'skills')">Kỹ Năng</button>
        <button class="tab-link" id="tab-btn-airship-${acc.line_uid}" onclick="switchTab('${acc.line_uid}', 'airship')">Phi Thuyền</button>
        <button class="tab-link" id="tab-btn-followers-${acc.line_uid}" onclick="switchTab('${acc.line_uid}', 'followers')">Companion</button>
        <button class="tab-link" id="tab-btn-logs-${acc.line_uid}" onclick="switchTab('${acc.line_uid}', 'logs')">Nhật Ký</button>
      </div>

      <div class="card-tab-content">
        <div class="tab-pane active" id="pane-core-${acc.line_uid}">
          <div class="settings-group" style="border: 1px solid rgba(165,180,252,0.15); background: rgba(165,180,252,0.02); border-radius: 12px; padding: 10px 12px; margin-bottom: 10px;">
            <div class="toggle-control">
              <span class="toggle-label" style="font-weight: 700; color: #a5b4fc;">🚀 Chạy treo máy (Bot)</span>
              <label class="switch">
                <input type="checkbox" id="chk-bot-loop-${acc.line_uid}" onchange="toggleBotLoop('${acc.line_uid}')">
                <span class="slider"></span>
              </label>
            </div>
          </div>
          <div class="settings-group">
            <div class="toggle-control">
              <span class="toggle-label">🤖 Auto Combat (bot)</span>
              <label class="switch">
                <input type="checkbox" id="chk-bot-${acc.line_uid}" onchange="toggleSetting('${acc.line_uid}', 'bot')">
                <span class="slider"></span>
              </label>
            </div>
            <div class="toggle-control">
              <span class="toggle-label">📍 Lock Position</span>
              <label class="switch">
                <input type="checkbox" id="chk-lock_pos-${acc.line_uid}" onchange="toggleSetting('${acc.line_uid}', 'lock_pos')">
                <span class="slider"></span>
              </label>
            </div>
            <div class="toggle-control">
              <span class="toggle-label">⚡ Auto Tăng Điểm</span>
              <label class="switch">
                <input type="checkbox" id="chk-autostats-${acc.line_uid}" onchange="toggleSetting('${acc.line_uid}', 'autoStats')">
                <span class="slider"></span>
              </label>
            </div>
            <div class="toggle-control">
              <span class="toggle-label">🛡️ Auto Nâng Armor</span>
              <label class="switch">
                <input type="checkbox" id="chk-autogear-${acc.line_uid}" onchange="toggleSetting('${acc.line_uid}', 'autoGear')">
                <span class="slider"></span>
              </label>
            </div>
          </div>
          <div class="settings-group">
            <div class="input-control">
              <label for="num-radius-${acc.line_uid}">explore_radius (m)</label>
              <input type="number" id="num-radius-${acc.line_uid}" value="300" onchange="updateNumericSetting('${acc.line_uid}', 'explore_radius')">
            </div>
            <div class="input-control">
              <label for="num-potion-${acc.line_uid}">Bơm Potion khi HP &lt; (%)</label>
              <input type="number" id="num-potion-${acc.line_uid}" value="50" onchange="updateNumericSetting('${acc.line_uid}', 'auto_potion_threshold')">
            </div>
          </div>

          <div class="settings-group">
            <div class="toggle-control">
              <span class="toggle-label">🗺️ Auto Warp Map</span>
              <label class="switch">
                <input type="checkbox" id="chk-automap-${acc.line_uid}" onchange="toggleSetting('${acc.line_uid}', 'autoMap')">
                <span class="slider"></span>
              </label>
            </div>
            <div class="input-control">
              <label for="sel-map-${acc.line_uid}">Bản đồ di chuyển</label>
              <select id="sel-map-${acc.line_uid}" onchange="changeTargetMap('${acc.line_uid}', this.value)" style="background: rgba(0,0,0,0.3); border: 1px solid var(--border-color); border-radius: 6px; color: #fff; padding: 4px 6px; font-family: inherit; font-size: 0.85rem; outline: none; margin-top:2px;">
                <option value="1">🌿 Thung lũng Trung tâm (Lv.1+)</option>
                <option value="2">🏜️ Sa mạc Vĩnh hằng (Lv.25+)</option>
                <option value="3">❄️ Vùng đất Băng giá (Lv.40+)</option>
                <option value="4">🏛️ Đấu trường Arena (Lv.20+)</option>
              </select>
            </div>
          </div>

          <div class="settings-group">
            <div class="toggle-control">
              <span class="toggle-label">📍 Auto Farm Zone</span>
              <label class="switch">
                <input type="checkbox" id="chk-autozone-${acc.line_uid}" onchange="toggleSetting('${acc.line_uid}', 'autoZone')">
                <span class="slider"></span>
              </label>
            </div>
            <div class="input-control">
              <label for="sel-zone-${acc.line_uid}">Khu vực farm (Zone)</label>
              <select id="sel-zone-${acc.line_uid}" onchange="changeTargetZone('${acc.line_uid}', this.value)" style="background: rgba(0,0,0,0.3); border: 1px solid var(--border-color); border-radius: 6px; color: #fff; padding: 4px 6px; font-family: inherit; font-size: 0.85rem; outline: none; margin-top:2px;">
                <option value="">🗺️ Chọn khu vực (Zone)...</option>
              </select>
            </div>
          </div>

          <div class="settings-group">
            <div class="toggle-control">
              <span class="toggle-label">👿 Auto Săn Boss MVP</span>
              <label class="switch">
                <input type="checkbox" id="chk-automvp-${acc.line_uid}" onchange="toggleSetting('${acc.line_uid}', 'autoMVP')">
                <span class="slider"></span>
              </label>
            </div>
            <div class="toggle-control">
              <span class="toggle-label">🏟️ Auto Đấu Trường</span>
              <label class="switch">
                <input type="checkbox" id="chk-autoarena-${acc.line_uid}" onchange="toggleSetting('${acc.line_uid}', 'autoArena')">
                <span class="slider"></span>
              </label>
            </div>
          </div>

          <div style="font-size:0.85rem; font-weight:700; color:var(--text-secondary); margin-top:5px;">Chỉ số chính (Stat Points còn lại: <span id="pts-val-${acc.line_uid}">0</span>)</div>
          <div class="stats-list" id="stats-list-${acc.line_uid}">
            <!-- Stat rows rendered dynamically -->
          </div>
        </div>

        <!-- Skills Tab Pane -->
        <div class="tab-pane" id="pane-skills-${acc.line_uid}">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <div style="font-size:0.9rem; font-weight:700;">⚡ Skill Points: <span id="sk-pts-${acc.line_uid}">0</span></div>
            <div class="toggle-control" style="padding:6px 10px;">
              <span class="toggle-label" style="font-size:0.8rem; margin-right:8px;">Auto Nâng Kỹ Năng</span>
              <label class="switch">
                <input type="checkbox" id="chk-autoskills-${acc.line_uid}" onchange="toggleSetting('${acc.line_uid}', 'autoSkills')">
                <span class="slider"></span>
              </label>
            </div>
          </div>
          <div class="skills-list" id="skills-list-${acc.line_uid}">
            <!-- Skills rendered dynamically -->
          </div>
        </div>

        <!-- Airship Tab Pane -->
        <div class="tab-pane" id="pane-airship-${acc.line_uid}">
          <div class="airship-panel" id="airship-panel-${acc.line_uid}">
            <!-- Airship details rendered dynamically -->
          </div>
        </div>

        <!-- Followers Tab Pane -->
        <div class="tab-pane" id="pane-followers-${acc.line_uid}">
          <div class="toggle-control" style="margin-bottom:10px;">
            <span class="toggle-label">Auto Nâng Companion (Cat & Drone)</span>
            <label class="switch">
              <input type="checkbox" id="chk-autocompanion-${acc.line_uid}" onchange="toggleSetting('${acc.line_uid}', 'autoCompanion')">
              <span class="slider"></span>
            </label>
          </div>
          <div style="display:flex; flex-direction:column; gap:10px;" id="followers-list-${acc.line_uid}">
            <!-- Followers details rendered dynamically -->
          </div>
        </div>

        <!-- Logs Tab Pane -->
        <div class="tab-pane" id="pane-logs-${acc.line_uid}">
          <div class="log-terminal" id="terminal-${acc.line_uid}">
            <!-- Log lines will be appended here -->
          </div>
        </div>
      </div>
    `;
  }

  // Update card UI with fresh account data
  function updateCard(acc) {
    const card = document.getElementById(`card-${acc.line_uid}`);
    if (!card) return;

    // Status badge
    const badge = document.getElementById(`status-badge-${acc.line_uid}`);
    if (acc.clientActive) {
      card.className = `account-card running client-active`;
      badge.className = 'badge badge-info';
      badge.textContent = 'Chơi Tay';
    } else {
      card.className = `account-card ${acc.status}`;
      badge.className = `badge badge-${acc.status}`;
      badge.textContent = acc.status === 'running' ? 'Đang Treo' : acc.status === 'idle' ? 'Tạm Dừng' : 'Lỗi';
    }

    if (!acc.player) {
      // Header and indicators only if player object is missing (polling failed)
      return;
    }

    const p = acc.player;

    // Name and Lv
    document.getElementById(`name-${acc.line_uid}`).textContent = acc.name;
    document.getElementById(`lv-txt-${acc.line_uid}`).textContent = `Lv. ${p.lv || 1} (Tọa độ: ${p.x}, ${p.y} - Map: ${p.map})`;

    // Vitals
    const hpPct = p.hp_max > 0 ? (p.hp / p.hp_max) * 100 : 0;
    const hpBar = document.getElementById(`hp-bar-${acc.line_uid}`);
    hpBar.style.width = `${hpPct}%`;
    document.getElementById(`hp-txt-${acc.line_uid}`).textContent = `${p.hp} / ${p.hp_max}`;

    // Armor (Armor Max formula is (100 + (VIT_eff-5)/5 + (STR-5)/2 + armor_lv*10) approx
    const armorMax = 100 + (p.armor_lv || 0) * 10;
    const armorPct = Math.min(100, Math.max(0, ((p.hp_max - p.hp) > 0 ? 50 : 100))); // Dynamic display fallback
    const armorBar = document.getElementById(`armor-bar-${acc.line_uid}`);
    // Let's use simple logic: if p.armor_max or similar is not returned, show armor_lv
    armorBar.style.width = `${Math.min(100, (p.armor_lv / 50) * 100)}%`;
    document.getElementById(`armor-txt-${acc.line_uid}`).textContent = `Cấp giáp: ${p.armor_lv || 0}`;

    // Resource row
    document.getElementById(`res-gold-${acc.line_uid}`).textContent = p.gold ? p.gold.toLocaleString() : '0';
    document.getElementById(`res-wood-${acc.line_uid}`).textContent = p.wood ? p.wood.toLocaleString() : '0';
    document.getElementById(`res-stone-${acc.line_uid}`).textContent = p.stone ? p.stone.toLocaleString() : '0';
    document.getElementById(`res-iron-${acc.line_uid}`).textContent = p.iron ? p.iron.toLocaleString() : '0';
    document.getElementById(`res-copper-${acc.line_uid}`).textContent = p.copper ? p.copper.toLocaleString() : '0';
    document.getElementById(`res-herb-${acc.line_uid}`).textContent = p.herb ? p.herb.toLocaleString() : '0';

    // Settings checkboxes states
    const chkBotLoop = document.getElementById(`chk-bot-loop-${acc.line_uid}`);
    if (chkBotLoop && document.activeElement !== chkBotLoop) chkBotLoop.checked = acc.status === 'running';

    const chkBot = document.getElementById(`chk-bot-${acc.line_uid}`);
    if (document.activeElement !== chkBot) chkBot.checked = acc.settings.bot == 1;

    const chkLock = document.getElementById(`chk-lock_pos-${acc.line_uid}`);
    if (document.activeElement !== chkLock) chkLock.checked = acc.settings.lock_pos == 1;

    const chkAutoStats = document.getElementById(`chk-autostats-${acc.line_uid}`);
    if (document.activeElement !== chkAutoStats) chkAutoStats.checked = acc.settings.autoStats === true;

    const chkAutoGear = document.getElementById(`chk-autogear-${acc.line_uid}`);
    if (document.activeElement !== chkAutoGear) chkAutoGear.checked = acc.settings.autoGear === true;

    const chkAutoSkills = document.getElementById(`chk-autoskills-${acc.line_uid}`);
    if (chkAutoSkills && document.activeElement !== chkAutoSkills) chkAutoSkills.checked = acc.settings.autoSkills === true;

    const chkAutoComp = document.getElementById(`chk-autocompanion-${acc.line_uid}`);
    if (chkAutoComp && document.activeElement !== chkAutoComp) chkAutoComp.checked = acc.settings.autoCompanion === true;

    // Numeric inputs
    const numRadius = document.getElementById(`num-radius-${acc.line_uid}`);
    if (document.activeElement !== numRadius) numRadius.value = acc.settings.explore_radius;

    const numPotion = document.getElementById(`num-potion-${acc.line_uid}`);
    if (document.activeElement !== numPotion) numPotion.value = acc.settings.auto_potion_threshold;

    const chkAutoMap = document.getElementById(`chk-automap-${acc.line_uid}`);
    if (chkAutoMap && document.activeElement !== chkAutoMap) chkAutoMap.checked = acc.settings.autoMap === true;

    const selMap = document.getElementById(`sel-map-${acc.line_uid}`);
    if (selMap && document.activeElement !== selMap) selMap.value = acc.settings.targetMap || 1;

    const chkAutoZone = document.getElementById(`chk-autozone-${acc.line_uid}`);
    if (chkAutoZone && document.activeElement !== chkAutoZone) chkAutoZone.checked = acc.settings.autoZone === true;

    const selZone = document.getElementById(`sel-zone-${acc.line_uid}`);
    if (selZone) {
      const currentVal = acc.settings.targetZone ?? "";
      const spotsHash = JSON.stringify(acc.spots || {});
      if (selZone.dataset.spotsHash !== spotsHash) {
        let html = '<option value="">🗺️ Chọn khu vực (Zone)...</option>';
        if (acc.spots) {
          const spotsList = Object.values(acc.spots);
          spotsList.forEach((s, idx) => {
            html += `<option value="${idx}">${s.emoji || '📍'} Lv.${s.lv_min}-${s.lv_max} ${s.name}</option>`;
          });
        }
        selZone.innerHTML = html;
        selZone.dataset.spotsHash = spotsHash;
      }
      if (document.activeElement !== selZone) {
        selZone.value = currentVal;
      }
    }

    const chkAutoMVP = document.getElementById(`chk-automvp-${acc.line_uid}`);
    if (chkAutoMVP && document.activeElement !== chkAutoMVP) chkAutoMVP.checked = acc.settings.autoMVP === true;

    const chkAutoArena = document.getElementById(`chk-autoarena-${acc.line_uid}`);
    if (chkAutoArena && document.activeElement !== chkAutoArena) chkAutoArena.checked = acc.settings.autoArena === true;

    // Core Stats allocation UI
    document.getElementById(`pts-val-${acc.line_uid}`).textContent = p.stat_pts || 0;
    renderStatsList(acc);

    // Render tab contents based on active state
    const currentTab = activeTabs[acc.line_uid];
    if (currentTab === 'skills') {
      renderSkillsList(acc);
    } else if (currentTab === 'airship') {
      renderAirshipPanel(acc);
    } else if (currentTab === 'followers') {
      renderFollowersList(acc);
    } else if (currentTab === 'logs') {
      // Auto-trigger logs fetch
      fetchLogs(acc.line_uid);
    }
  }

  // Render stats list
  const statLabels = {
    str: 'STR (Sức mạnh)',
    agi: 'AGI (Linh hoạt)',
    vit: 'VIT (Thể lực)',
    intel: 'INT (Trí tuệ)',
    dex: 'DEX (Khéo léo)',
    luk: 'LUK (May mắn)'
  };

  function renderStatsList(acc) {
    const el = document.getElementById(`stats-list-${acc.line_uid}`);
    if (!el) return;
    
    const p = acc.player;
    const stats = ['str', 'agi', 'vit', 'intel', 'dex', 'luk'];
    const hasPoints = p.stat_pts > 0;

    let html = '';
    stats.forEach(st => {
      const val = p[st] || 5;
      html += `
        <div class="stat-up-item">
          <span class="stat-up-label" title="${statLabels[st]}">${st.toUpperCase()}: <b style="color:#a78bfa;">${val}</b></span>
          <div class="stat-up-actions">
            <button class="btn-mini" ${hasPoints ? '' : 'disabled'} onclick="triggerAction('${acc.line_uid}', 'stat_up', '${st}')">+</button>
            <button class="btn-mini" style="width:36px; background:rgba(124, 58, 237, 0.1);" ${hasPoints ? '' : 'disabled'} onclick="triggerAction('${acc.line_uid}', 'stat_up', '${st}', { amount: ${p.stat_pts} })">ALL</button>
          </div>
        </div>
      `;
    });
    el.innerHTML = html;
  }

  // Render skills tab list
  function renderSkillsList(acc) {
    const el = document.getElementById(`skills-list-${acc.line_uid}`);
    if (!el) return;

    const p = acc.player;
    const hasSp = p.skill_pts > 0;
    
    // Parse skills list
    let skills = {};
    try {
      skills = typeof p.skills === 'object' ? p.skills : JSON.parse(p.skills || '{}');
    } catch (e) {}

    // Main skill trees
    const SKILLS_LIST = [
      { id: 'crit_shot', name: 'Critical Shot 🎯', max: 10 },
      { id: 'kill_shot', name: 'Kill Shot 💀', max: 10 },
      { id: 'explosive_shot', name: 'Explosive Knife 💥', max: 10 },
      { id: 'lock_on', name: 'Lock-ON 🧿', max: 10 },
      { id: 'triple_knife', name: 'Triple Knife 🔱', max: 10 },
      
      { id: 'tough_body', name: 'Tough Body ❤️', max: 10 },
      { id: 'armor_up', name: 'Armor Up 🛡️', max: 10 },
      { id: 'hp_regen', name: 'HP Regen 💚', max: 10 },
      { id: 'pull_monster', name: 'Magnet Pull 🧲', max: 10 },
      
      { id: 'knife_atk', name: 'Melee Training 🗡️', max: 10 },
      { id: 'double_attack', name: 'Double Attack ⚔️', max: 10 },
      { id: 'spin_attack', name: 'Spin Attack 🌀', max: 10 },
      
      { id: 'deploy_turret', name: 'Deploy Turret 🗼', max: 10 },
      { id: 'turret_rapid', name: 'Turret Duration ⏳', max: 10 },
      { id: 'twin_turret', name: 'Twin Turret 🗼', max: 10 }
    ];

    document.getElementById(`sk-pts-${acc.line_uid}`).textContent = p.skill_pts || 0;

    let html = '';
    SKILLS_LIST.forEach(sk => {
      const lv = skills[sk.id] || 0;
      const isMax = lv >= sk.max;
      
      // Determine if skill is unlocked based on client req tree
      let unlocked = true;
      if (sk.id === 'kill_shot') unlocked = (skills['crit_shot'] || 0) >= 3;
      else if (sk.id === 'explosive_shot') unlocked = p.lv >= 30 && (skills['crit_shot'] || 0) >= 5 && (skills['kill_shot'] || 0) >= 5;
      else if (sk.id === 'lock_on') unlocked = p.lv >= 40 && (skills['explosive_shot'] || 0) >= 5;
      else if (sk.id === 'triple_knife') unlocked = p.lv >= 50 && (skills['lock_on'] || 0) >= 5;
      else if (sk.id === 'armor_up') unlocked = (skills['tough_body'] || 0) >= 3;
      else if (sk.id === 'hp_regen') unlocked = (skills['tough_body'] || 0) >= 5;
      else if (sk.id === 'pull_monster') unlocked = p.lv >= 30 && (skills['hp_regen'] || 0) >= 5 && (skills['armor_up'] || 0) >= 5;
      else if (sk.id === 'double_attack') unlocked = (skills['knife_atk'] || 0) >= 5;
      else if (sk.id === 'spin_attack') unlocked = p.lv >= 30 && (skills['knife_atk'] || 0) >= 5 && (skills['double_attack'] || 0) >= 5;
      else if (sk.id === 'turret_rapid') unlocked = (skills['deploy_turret'] || 0) >= 3;
      else if (sk.id === 'twin_turret') unlocked = p.lv >= 30 && (skills['deploy_turret'] || 0) >= 5 && (skills['turret_rapid'] || 0) >= 5;

      const canUpgrade = unlocked && hasSp && !isMax;

      html += `
        <div class="skill-row-ui" style="${unlocked ? '' : 'opacity: 0.5;'}">
          <div class="skill-meta">
            <span class="skill-name-ui">${sk.name}</span>
            <span class="skill-level-ui">Level ${lv}/${sk.max}</span>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            ${unlocked ? '' : '<span style="font-size:0.75rem; color:var(--color-danger);">Khóa 🔒</span>'}
            <button class="btn-mini" style="width:50px; font-size:0.75rem;" ${canUpgrade ? '' : 'disabled'} 
              onclick="triggerAction('${acc.line_uid}', 'skill_up', null, { skill_id: '${sk.id}' })">
              ${isMax ? 'MAX' : '+ Nâng'}
            </button>
          </div>
        </div>
      `;
    });

    el.innerHTML = html;
  }

  // Render Airship tab details
  function renderAirshipPanel(acc) {
    const el = document.getElementById(`airship-panel-${acc.line_uid}`);
    if (!el) return;

    const p = acc.player;
    const hlv = p.house_lv || 0;

    if (hlv < 1) {
      el.innerHTML = `
        <div style="text-align:center; padding:30px 10px;">
          <p style="font-size:0.9rem; color:var(--text-secondary); margin-bottom:15px;">Tài khoản chưa xây dựng Phi Thuyền</p>
          <button class="btn btn-primary" style="font-size:0.85rem;" onclick="triggerAction('${acc.line_uid}', 'house_build')">🔨 Xây Dựng Phi Thuyền</button>
        </div>
      `;
      return;
    }

    // Solar Cell
    const solarLv = p.solar_cell_lv || 0;
    const maxEnergy = hlv * 60;
    const energyNow = p.house_energy || 0;
    const energyPct = Math.round((energyNow / maxEnergy) * 100);

    // Production masks / switches
    const isPistolOn = (p.house_prod_pistol ?? 1) == 1;
    const isSniperOn = (p.house_prod_sniper ?? 1) == 1;
    const isRobotOn = (p.house_prod_robot ?? 1) == 1;
    const isPotionOn = (p.house_prod_potion ?? 1) == 1;

    el.innerHTML = `
      <div class="airship-head">
        <span class="airship-lv-txt">🛸 Phi Thuyền Orion <b style="color:var(--color-accent)">Lv.${hlv}</b></span>
        <button class="btn-mini" style="width:70px; font-size:0.75rem;" onclick="triggerAction('${acc.line_uid}', 'house_up')">Upgrade</button>
      </div>

      <div class="energy-bar-wrap">
        <div class="energy-text">
          <span>⚡ Năng Lượng</span>
          <span>${energyNow} / ${maxEnergy} (${energyPct}%)</span>
        </div>
        <div class="bar-container" style="height:8px;">
          <div class="bar-fill bar-energy" style="width:${energyPct}%;"></div>
        </div>
      </div>

      <div style="background-color:rgba(0,0,0,0.15); padding:10px; border-radius:10px; border:1px solid var(--border-color); display:flex; justify-content:space-between; align-items:center;">
        <div style="display:flex; flex-direction:column; gap:2px;">
          <span style="font-size:0.85rem; font-weight:600;">☀️ Solar Cell (Lv.${solarLv})</span>
          <span style="font-size:0.75rem; color:var(--text-secondary)">Tự động tạo +${solarLv * 27} năng lượng / phút</span>
        </div>
        <button class="btn-mini" style="width:65px; font-size:0.75rem;" onclick="triggerAction('${acc.line_uid}', 'upgrade_solar_cell')">Upgrade</button>
      </div>

      <div style="font-size:0.8rem; font-weight:700; color:var(--text-secondary); margin-bottom:-4px;">Xưởng Chế Tạo Khí Tài</div>
      <div class="production-grid">
        <div class="prod-card">
          <div class="prod-header-ui">
            <span class="prod-title-ui">🗡️ Dao Khว้าง Nhẹ</span>
            <button class="btn-mini" style="width:40px; font-size:0.7rem;" onclick="triggerAction('${acc.line_uid}', 'house_toggle', 'pistol')">Bật/Tắt</button>
          </div>
          <span class="prod-status-ui ${isPistolOn ? 'active' : ''}">${isPistolOn ? '🟢 Đang sản xuất' : '🔴 Tạm dừng'}</span>
        </div>

        <div class="prod-card">
          <div class="prod-header-ui">
            <span class="prod-title-ui">🗡️ Phi Đao Nặng</span>
            <button class="btn-mini" style="width:40px; font-size:0.7rem;" onclick="triggerAction('${acc.line_uid}', 'house_toggle', 'sniper')">Bật/Tắt</button>
          </div>
          <span class="prod-status-ui ${isSniperOn ? 'active' : ''}">${isSniperOn ? '🟢 Đang sản xuất' : '🔴 Tạm dừng'}</span>
        </div>

        <div class="prod-card">
          <div class="prod-header-ui">
            <span class="prod-title-ui">🦾 Đạn Hỏa Lực</span>
            <button class="btn-mini" style="width:40px; font-size:0.7rem;" onclick="triggerAction('${acc.line_uid}', 'house_toggle', 'robot')">Bật/Tắt</button>
          </div>
          <span class="prod-status-ui ${isRobotOn ? 'active' : ''}">${isRobotOn ? '🟢 Đang sản xuất' : '🔴 Tạm dừng'}</span>
        </div>

        <div class="prod-card">
          <div class="prod-header-ui">
            <span class="prod-title-ui">💊 Bình HP Potion</span>
            <button class="btn-mini" style="width:40px; font-size:0.7rem;" onclick="triggerAction('${acc.line_uid}', 'toggle_house_potion_prod_tier', null, { tier: 1, on: ${isPotionOn ? 0 : 1} })">Bật/Tắt</button>
          </div>
          <span class="prod-status-ui ${isPotionOn ? 'active' : ''}">${isPotionOn ? '🟢 Đang sản xuất' : '🔴 Tạm dừng'}</span>
        </div>
      </div>
    `;
  }

  // Render Followers list
  function renderFollowersList(acc) {
    const el = document.getElementById(`followers-list-${acc.line_uid}`);
    if (!el) return;

    const p = acc.player;
    
    // Followers levels
    const catLv = p.cat_lv || 0;
    const droneLv = p.drone_lv || 0;
    const priestLv = p.priest_lv || 0;
    const robotLv = p.robot_lv || 1;

    el.innerHTML = `
      <div class="follower-card">
        <div class="follower-info">
          <span class="follower-title">🐈 Mèo Vận Chuyển (Cat)</span>
          <span class="follower-lv">Cấp độ: ${catLv}/30 (Vận chuyển vật tư từ xa)</span>
        </div>
        <button class="btn-mini" style="width:65px; font-size:0.75rem;" onclick="triggerAction('${acc.line_uid}', 'upgrade_cat')">Nâng Cấp</button>
      </div>

      <div class="follower-card">
        <div class="follower-info">
          <span class="follower-title">🛸 Drone Tự Hành</span>
          <span class="follower-lv">Cấp độ: ${droneLv}/30 (Nhặt đồ và quái)</span>
        </div>
        <button class="btn-mini" style="width:65px; font-size:0.75rem;" onclick="triggerAction('${acc.line_uid}', 'upgrade_drone')">Nâng Cấp</button>
      </div>

      <div class="follower-card">
        <div class="follower-info">
          <span class="follower-title">⛪ Companion Priest</span>
          <span class="follower-lv">Cấp độ: ${priestLv}/30 (Hỗ trợ hồi phục giáp & HP)</span>
        </div>
        <button class="btn-mini" style="width:65px; font-size:0.75rem;" onclick="triggerAction('${acc.line_uid}', 'priest_up')">Nâng Cấp</button>
      </div>

      <div class="follower-card">
        <div class="follower-info">
          <span class="follower-title">🤖 Thể Bản Titan Robot</span>
          <span class="follower-lv">Cấp độ: ${robotLv}/100 (Hỗ trợ tấn công)</span>
        </div>
        <button class="btn-mini" style="width:65px; font-size:0.75rem;" onclick="triggerAction('${acc.line_uid}', 'robot_body_up')">Nâng Cấp</button>
      </div>
    `;
  }

  // Switch Tab
  window.switchTab = function(uid, tabId) {
    activeTabs[uid] = tabId;
    
    // Toggle active link class
    const tabLinks = document.querySelectorAll(`#card-${uid} .tab-link`);
    tabLinks.forEach(link => {
      link.classList.toggle('active', link.id === `tab-btn-${tabId}-${uid}`);
    });

    // Toggle active pane class
    const panes = document.querySelectorAll(`#card-${uid} .tab-pane`);
    panes.forEach(pane => {
      pane.classList.toggle('active', pane.id === `pane-${tabId}-${uid}`);
    });

    // If switching to logs, trigger immediate logs load
    if (tabId === 'logs') {
      fetchLogs(uid);
    } else {
      // Re-trigger specific panel updates
      fetchAccounts();
    }
  };

  // Fetch account terminal logs
  async function fetchLogs(uid) {
    try {
      const response = await fetch(`/api/accounts/${uid}/logs`);
      const logs = await response.json();
      
      const term = document.getElementById(`terminal-${uid}`);
      if (!term) return;

      term.innerHTML = '';
      if (logs.length === 0) {
        term.innerHTML = `<div class="log-line"><span class="log-text-content">Không có nhật ký hoạt động nào.</span></div>`;
        return;
      }

      logs.forEach(l => {
        const line = document.createElement('div');
        line.className = 'log-line';
        
        let typeClass = 'system';
        if (l.type === 'kill') typeClass = 'kill';
        else if (l.type === 'drop') typeClass = 'drop';
        else if (l.type === 'levelup') typeClass = 'levelup';
        else if (l.type === 'error') typeClass = 'error';
        else if (l.type === 'action') typeClass = 'action';
        
        line.innerHTML = `
          <span class="log-time">[${l.time}]</span>
          <span class="log-type ${typeClass}">${l.type}</span>
          <span class="log-text-content">${l.msg}</span>
        `;
        term.appendChild(line);
      });

      // Scroll to bottom
      term.scrollTop = term.scrollHeight;
    } catch (err) {
      console.error('Error fetching logs:', err);
    }
  }

  // Open Client game window
  window.openGameLink = function(uid, token) {
    const url = `/play?line_uid=${uid}&session_token=${token}`;
    window.open(url, '_blank');
  };

  // Open Edit Account modal
  window.openEditTokenModal = function(uid) {
    const nameEl = document.getElementById(`name-${uid}`);
    const currentName = nameEl ? nameEl.textContent : '';
    document.getElementById('edit-acc-uid').value = uid;
    document.getElementById('edit-acc-name').value = currentName;
    document.getElementById('edit-acc-token').value = '';
    editAccountModal.classList.add('open');
    editModalError.textContent = '';
  };

  // Delete account from system
  window.deleteAccount = async function(uid) {
    if (!confirm('Bạn có chắc chắn muốn xóa tài khoản này khỏi trình quản lý?')) return;
    
    try {
      const response = await fetch(`/api/accounts/${uid}`, {
        method: 'DELETE'
      });
      if (response.ok) {
        fetchAccounts();
      }
    } catch (err) {
      console.error('Error deleting account:', err);
    }
  };

  // Update Settings (Toggles)
  window.toggleSetting = async function(uid, settingKey) {
    const chk = document.getElementById(`chk-${settingKey.toLowerCase()}-${uid}`);
    if (!chk) return;
    
    const val = chk.checked;
    try {
      await fetch(`/api/accounts/${uid}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [settingKey]: val })
      });
    } catch (err) {
      console.error('Error updating setting:', err);
    }
  };

  // Update Numeric Settings
  window.updateNumericSetting = async function(uid, settingKey) {
    let input = document.getElementById(`num-${settingKey.replace(/_/g, '-')}-${uid}`);
    if (!input) {
      input = document.getElementById(`sel-${settingKey.replace(/_/g, '-')}-${uid}`);
    }
    if (!input) return;

    const val = isNaN(parseInt(input.value)) ? 0 : parseInt(input.value);
    try {
      await fetch(`/api/accounts/${uid}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [settingKey]: val })
      });
    } catch (err) {
      console.error('Error updating setting:', err);
    }
  };

  // Save map and warp immediately
  window.changeTargetMap = async function(uid, mapId) {
    const val = parseInt(mapId) || 1;
    try {
      // 1. Save setting
      await fetch(`/api/accounts/${uid}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetMap: val })
      });
      // 2. Trigger instant warp action
      await triggerAction(uid, 'warp', val);
    } catch (err) {
      console.error('Error changing target map:', err);
    }
  };

  // Save zone and enable autoZone immediately
  window.changeTargetZone = async function(uid, zoneIdx) {
    if (zoneIdx === "") return;
    const val = parseInt(zoneIdx);
    try {
      // 1. Save setting & enable autoZone
      await fetch(`/api/accounts/${uid}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetZone: val, autoZone: true })
      });
      // 2. Refresh immediately
      fetchAccounts();
    } catch (err) {
      console.error('Error changing target zone:', err);
    }
  };

  // Start or Stop bot loop
  window.toggleBotLoop = async function(uid) {
    const chk = document.getElementById(`chk-bot-loop-${uid}`);
    if (!chk) return;
    
    const action = chk.checked ? 'start' : 'stop';
    
    try {
      const response = await fetch(`/api/accounts/${uid}/${action}`, {
        method: 'POST'
      });
      if (response.ok) {
        fetchAccounts();
      }
    } catch (err) {
      console.error('Error toggling bot status:', err);
    }
  };

  // Trigger manual API actions from frontend buttons
  window.triggerAction = async function(uid, actionName, paramVal = null, extraData = null) {
    const payload = {
      action: actionName
    };
    if (paramVal) payload.param = paramVal;
    if (extraData) payload.extra = extraData;

    try {
      const response = await fetch(`/api/accounts/${uid}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await response.json();
      if (data.error) {
        alert(`Thao tác thất bại: ${data.error}`);
      } else {
        // Refresh account details
        fetchAccounts();
      }
    } catch (err) {
      console.error('Error triggering action:', err);
    }
  };

  // Periodic updates
  fetchAccounts();
  setInterval(fetchAccounts, 2000);
});
