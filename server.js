const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const compression = require('compression');
const { fetch, Agent } = require('undici');

const app = express();
const PORT = 3000;

// Connection pool for outbound requests to game server
const gameAgent = new Agent({
  connect: { timeout: 10000 },
  keepAliveTimeout: 30000,
  keepAliveMaxTimeout: 60000,
  pipelining: 1,
  connections: 50,
});

// Enable Gzip/Brotli compression for static and API responses (excluding image files)
app.use(compression({
  level: 6,
  threshold: 1024,
  filter: (req, res) => {
    if (req.path.match(/\.(png|jpg|gif|webp)$/i)) return false;
    return compression.filter(req, res);
  }
}));

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public'), {
  maxAge: '7d',
  etag: true,
  lastModified: true
}));

// Path to accounts config
const ACCOUNTS_FILE = path.join(__dirname, 'accounts.json');

// In-memory data store for bot instances
let botInstances = {};

const MAP_DEFS = [
  { id: 1, name: 'Thung lũng Trung tâm (Map 1)', req: 1 },
  { id: 2, name: 'Sa mạc Vĩnh hằng (Map 2)', req: 25 },
  { id: 3, name: 'Vùng đất Băng giá (Map 3)', req: 40 },
  { id: 4, name: 'Đấu trường Arena (Map 4)', req: 20 }
];

// Load accounts
function loadAccounts() {
  try {
    if (fs.existsSync(ACCOUNTS_FILE)) {
      const data = fs.readFileSync(ACCOUNTS_FILE, 'utf8');
      return JSON.parse(data || '[]');
    }
  } catch (err) {
    console.error('Error reading accounts file:', err);
  }
  return [];
}

// Save accounts
function saveAccounts(accounts) {
  try {
    fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(accounts, null, 2), 'utf8');
  } catch (err) {
    console.error('Error writing accounts file:', err);
  }
}

// Game formulas
function tierGold(lv) {
  lv = Math.max(1, lv);
  const START = [100, 2000, 5000, 10000, 19000, 36000, 69000, 134000, 263000, 520000];
  const END   = [1000, 3000, 6000, 11000, 20000, 37000, 70000, 135000, 264000, 521000];
  let b = Math.floor((lv - 1) / 10);
  if (b > 9) b = 9;
  const pos = (lv - 1) % 10;
  return Math.round((START[b] + pos * (END[b] - START[b]) / 9) / 100) * 100;
}

function tierRes(lv) {
  lv = Math.max(1, lv);
  let b = Math.floor((lv - 1) / 10);
  if (b > 9) b = 9;
  return lv * (10 + 20 * b);
}

function _upgCostMult(t) {
  if (t < 20) return 1.0;
  const band = Math.floor(t / 10);
  return 1.1 + 0.25 * (band - 2);
}

function getArmorUpgradeCost(armorLv) {
  const nextLv = armorLv + 1;
  const mult = _upgCostMult(nextLv);
  return {
    gold: Math.ceil(tierGold(nextLv) * mult),
    stone: Math.ceil(tierRes(nextLv) * mult)
  };
}

function getCatUpgradeCost(catLv) {
  const nextLv = catLv + 1;
  const mult = _upgCostMult(nextLv);
  return {
    gold: Math.ceil(tierGold(nextLv) * mult),
    stone: Math.ceil(tierRes(nextLv) * mult)
  };
}

function getDroneUpgradeCost(droneLv) {
  const nextLv = droneLv + 1;
  const mult = _upgCostMult(nextLv);
  return {
    gold: Math.ceil(tierGold(nextLv) * mult),
    copper: Math.ceil(tierRes(nextLv) * mult)
  };
}

function getMineUpgradeCost(mineLv) {
  const nextLv = mineLv + 1;
  const mult = _upgCostMult(nextLv);
  const res = Math.ceil(tierRes(nextLv) * mult);
  return {
    gold: Math.ceil(tierGold(nextLv) * mult),
    wood: res,
    stone: res,
    iron: res,
    copper: res
  };
}

// Skill prerequisites checking helper
const SKILL_REQS = {
  crit_shot: { player_lv: 1 },
  kill_shot: { player_lv: 1, skill: 'crit_shot', lv: 3 },
  explosive_shot: { player_lv: 30, skills: [{ skill: 'crit_shot', lv: 5 }, { skill: 'kill_shot', lv: 5 }] },
  lock_on: { player_lv: 40, skill: 'explosive_shot', lv: 5 },
  triple_knife: { player_lv: 50, skill: 'lock_on', lv: 5 },
  tough_body: { player_lv: 1 },
  armor_up: { player_lv: 1, skill: 'tough_body', lv: 3 },
  hp_regen: { player_lv: 1, skill: 'tough_body', lv: 5 },
  pull_monster: { player_lv: 30, skills: [{ skill: 'hp_regen', lv: 5 }, { skill: 'armor_up', lv: 5 }] },
  melee_return: { player_lv: 40, skill: 'pull_monster', lv: 5 },
  melee_charge: { player_lv: 50, skill: 'melee_return', lv: 5 },
  knife_atk: { player_lv: 1 },
  double_attack: { player_lv: 1, skill: 'knife_atk', lv: 5 },
  spin_attack: { player_lv: 30, skills: [{ skill: 'knife_atk', lv: 5 }, { skill: 'double_attack', lv: 5 }] },
  sword_cross: { player_lv: 40, skill: 'spin_attack', lv: 5 },
  sword_x: { player_lv: 50, skill: 'sword_cross', lv: 5 },
  deploy_turret: { player_lv: 1 },
  turret_rapid: { player_lv: 1, skill: 'deploy_turret', lv: 3 },
  twin_turret: { player_lv: 30, skills: [{ skill: 'deploy_turret', lv: 5 }, { skill: 'turret_rapid', lv: 5 }] }
};

function isSkillUnlocked(skillId, playerLv, skills) {
  const req = SKILL_REQS[skillId];
  if (!req) return true;
  
  if (req.player_lv && playerLv < req.player_lv) return false;
  
  if (req.skills) {
    return req.skills.every(c => (skills[c.skill] || 0) >= c.lv);
  }
  if (req.skill) {
    return (skills[req.skill] || 0) >= req.lv;
  }
  return true;
}

// Background poller manager
class BotInstance {
  constructor(account) {
    this.line_uid = account.line_uid;
    this.session_token = account.session_token;
    this.name = account.name;
    this.settings = account.settings || this.getDefaultSettings();
    
    this.player = null;
    this.logs = [];
    this.lastUpdate = null;
    this.error = null;
    this.status = 'idle';
    this.pollCount = 0;
    this.timer = null;
    this.isPolling = false;

    this.addLog('SYSTEM', `Khởi tạo bot cho tài khoản: ${this.name}`);
  }

  getDefaultSettings() {
    return {
      bot: 1,
      lock_pos: 0,
      explore_radius: 300,
      explore_cx: 1125,
      explore_cy: 1125,
      auto_potion_threshold: 50,
      lang: 'vi',
      autoStats: false,
      statsPriority: ['str', 'agi', 'vit', 'intel', 'dex', 'luk'],
      autoGear: false,
      autoSkills: false,
      skillsPriority: ['crit_shot', 'tough_body', 'hp_regen', 'armor_up', 'knife_atk'],
      autoCompanion: false,
      autoMines: false,
      defaultOre: 'stone',
      autoMap: false,
      targetMap: 1,
      autoZone: false,
      targetZone: 0,
      autoMVP: false,
      autoArena: false
    };
  }

  updateSettings(newSettings) {
    this.settings = { ...this.settings, ...newSettings };
    this.addLog('SYSTEM', 'Cập nhật cấu hình bot thành công');
  }

  addLog(type, msg) {
    const timestamp = new Date().toLocaleTimeString('vi-VN');
    this.logs.push({
      time: timestamp,
      type: type.toLowerCase(),
      msg: msg
    });
    if (this.logs.length > 200) {
      this.logs.shift();
    }
  }

  start() {
    if (this.timer) return;
    this.status = 'running';
    this.pollCount = 0;
    this.addLog('SYSTEM', 'Bắt đầu hoạt động (đang kết nối...)');
    
    const runPoll = async () => {
      if (this.status !== 'running') return;

      // Pause polling if client is active (heartbeat in last 12 seconds)
      if (this.lastClientActive && (Date.now() - this.lastClientActive < 12000)) {
        if (!this.clientActivePaused) {
          this.clientActivePaused = true;
          this.addLog('SYSTEM', '🎮 Phát hiện bạn đang mở Client Game. Tạm ngưng chạy bot ngầm để tránh xung đột...');
        }
        this.isPolling = false;
        if (this.status === 'running') {
          this.timer = setTimeout(runPoll, 2000);
        }
        return;
      }

      if (this.clientActivePaused) {
        this.clientActivePaused = false;
        this.addLog('SYSTEM', '🔌 Đã đóng Client Game. Tự động kích hoạt lại bot chạy ngầm...');
      }

      this.isPolling = true;
      try {
        await this.pollGame();
      } catch (err) {
        console.error(`Poll error for ${this.name}:`, err);
        this.error = err.message;
        this.addLog('ERROR', `Lỗi kết nối: ${err.message}`);
      } finally {
        this.isPolling = false;
        // Schedule next poll staggering
        if (this.status === 'running') {
          this.timer = setTimeout(runPoll, 2000);
        }
      }
    };

    // Stagger startup
    this.timer = setTimeout(runPoll, Math.random() * 1000);
  }

  stop(status = 'idle') {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.status = status;
    if (status === 'idle') {
      this.addLog('SYSTEM', 'Đã dừng hoạt động bot');
    }
  }

  async sendRequest(url, payload) {
    const headers = {
      'content-type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'accept': '*/*',
      'origin': 'https://ragnalok.online',
      'referer': 'https://ragnalok.online/human/'
    };

    const searchParams = new URLSearchParams(payload);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000); // 10s timeout
    
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: headers,
        body: searchParams.toString(),
        dispatcher: gameAgent,
        signal: controller.signal
      });

     if (!response.ok) {
      const bodyText = await response.text().catch(() => '');
      console.error(`[DEBUG 403] Status: ${response.status} | Body: ${bodyText.slice(0, 500)}`);
      throw new Error(`HTTP Error ${response.status}`);
      }

      const text = await response.text();
      try {
        return JSON.parse(text);
      } catch (e) {
        // If it returns HTML or Cloudflare challenge
        if (text.includes('cf-challenge') || text.includes('Cloudflare')) {
          throw new Error('Bị chặn bởi Cloudflare (Rate Limit/JS Challenge)');
        }
        throw new Error('Dữ liệu máy chủ trả về không hợp lệ (Không phải JSON)');
      }
    } catch (err) {
      if (err.name === 'AbortError') {
        throw new Error('Yêu cầu kết nối quá hạn (Timeout 10s)');
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  async pollGame() {
    this.pollCount++;
    // Request full payload on every 5th poll to keep cold values fresh
    const isFull = (this.pollCount % 5 === 0) ? 1 : 0;
    
    let exploreCx = this.player ? (this.settings.explore_cx || this.player.x) : this.settings.explore_cx;
    let exploreCy = this.player ? (this.settings.explore_cy || this.player.y) : this.settings.explore_cy;
    let exploreRadius = this.settings.explore_radius;
    let traveling = 0;
    let targetedMvp = false;

    // 1. Auto MVP Hunting (Priority 1)
    if (this.settings.autoMVP && this.bosses && this.bosses.length > 0) {
      const activeBoss = this.bosses.find(b => (b.hp || 0) > 0);
      if (activeBoss) {
        targetedMvp = true;
        if (this.player) {
          const dx = this.player.x - activeBoss.x;
          const dy = this.player.y - activeBoss.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist > 40) {
            exploreCx = activeBoss.x;
            exploreCy = activeBoss.y;
            exploreRadius = 300;
            traveling = 1;
            if (this.pollCount % 10 === 0) {
              this.addLog('SYSTEM', `⚔️ [Auto MVP] Đang di chuyển săn Boss: ${activeBoss.emoji || '👾'} ${activeBoss.name || 'Boss'} (Khoảng cách: ${Math.round(dist)}m)`);
            }
          } else {
            exploreCx = this.player.x;
            exploreCy = this.player.y;
            exploreRadius = 100;
            traveling = 0;
          }
        } else {
          exploreCx = activeBoss.x;
          exploreCy = activeBoss.y;
        }
      }
    }

    // 2. Auto Zone checking (Priority 2, only runs if no MVP is being targeted)
    if (!targetedMvp && this.settings.autoZone && this.spots) {
      const spotsList = Object.values(this.spots);
      const targetIdx = parseInt(this.settings.targetZone) || 0;
      if (spotsList[targetIdx]) {
        const spot = spotsList[targetIdx];
        if (this.player) {
          const dx = this.player.x - spot.cx;
          const dy = this.player.y - spot.cy;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist > 90) {
            exploreCx = spot.cx;
            exploreCy = spot.cy;
            exploreRadius = 300;
            traveling = 1;
            if (this.pollCount % 10 === 0) {
              this.addLog('SYSTEM', `🏃 [Tự động] Đang di chuyển đến Zone: ${spot.name} (Khoảng cách: ${Math.round(dist)}m)`);
            }
          } else {
            exploreCx = this.player.x;
            exploreCy = this.player.y;
            exploreRadius = 100; // Farm close when arrived
            traveling = 0;
          }
        } else {
          exploreCx = spot.cx;
          exploreCy = spot.cy;
        }
      }
    }

    const payload = {
      line_uid: this.line_uid,
      session_token: this.session_token,
      manual_dir: '',
      act: 1,
      full: isFull,
      bot: this.settings.bot ? 1 : 0,
      lock_pos: this.settings.lock_pos ? 1 : 0,
      explore_radius: exploreRadius,
      explore_cx: exploreCx,
      explore_cy: exploreCy,
      traveling: traveling,
      auto_potion_threshold: this.settings.auto_potion_threshold,
      have_static: this.spots ? 1 : 0,
      lang: 'vi'
    };

    const d = await this.sendRequest('https://ragnalok.online/human/xhrpg_game.php', payload);

    if (d.kicked) {
      this.status = 'failed';
      this.error = 'Tài khoản bị kick hoặc đăng nhập từ thiết bị khác';
      this.addLog('ERROR', 'Tài khoản bị đăng xuất (đăng nhập từ nơi khác)');
      this.stop('failed');
      return;
    }

    if (!d.ok) {
      this.error = d.error || 'Yêu cầu game trả về thất bại';
      this.addLog('ERROR', `Lỗi: ${this.error}`);
      return;
    }

    // Save spots list for map
    if (d.spots) {
      this.spots = d.spots;
    }

    // Save bosses list
    if (d.bosses) {
      this.bosses = d.bosses;
    }

    // Update player
    const prevP = this.player;
    this.player = d.player;
    this.lastUpdate = new Date().toISOString();
    this.error = null;

    // Detect map change
    if (prevP && prevP.map !== this.player.map) {
      this.spots = null; // Force reload static zone details for the new map
      this.bosses = null; // Clear bosses list to refresh on new map
      this.settings.autoZone = false;
      this.settings.targetZone = 0;
      
      // Save settings changes to accounts.json
      const currentAccounts = loadAccounts();
      const idx = currentAccounts.findIndex(acc => acc.line_uid === this.line_uid);
      if (idx !== -1) {
        currentAccounts[idx].settings = this.settings;
        saveAccounts(currentAccounts);
      }
      this.addLog('SYSTEM', `🗺️ Bản đồ thay đổi sang Map ${this.player.map}. Đã thiết lập lại mục tiêu khu vực.`);
    }

    // Carry forward cold fields if hot-only response
    if (prevP) {
      const COLD_FIELDS = [
        'module_inventory','sniper_module_inventory','knife_module_inventory','axe_module_inventory',
        'robot_module_inventory','robot_gun_module_inventory','railgun_module_inventory',
        'armor_module_inventory','house_module_inventory','turret_module_inventory',
        'cards','eggs','treasures','treasures_qty','hardware','hardware_qty','weapon_parts','weapon_parts_qty',
        'house_parts','house_parts_qty','stat_parts','stat_parts_qty'
      ];
      for (const f of COLD_FIELDS) {
        if (this.player[f] === undefined && prevP[f] !== undefined) {
          this.player[f] = prevP[f];
        }
      }
    }

    // Process events
    if (d.events && d.events.length) {
      const filtered = d.events.filter(e =>
        e.type !== 'beam' && e.type !== 'explosion' && e.type !== 'orion' && e.type !== 'cannon' &&
        e.type !== 'lockon' && e.type !== 'tri_knife' && e.type !== 'shock_ring' && e.type !== 'sword_skill' &&
        e.type !== 'arrow' && e.type !== 'mon_atk' &&
        !(e.type === 'hit' && !(e.icon && e.icon.startsWith('✨')))
      );
      
      filtered.forEach(e => {
        if (e.msg) {
          // Clean HTML tags from messages
          const cleanMsg = e.msg.replace(/<[^>]*>/g, '');
          this.addLog(e.type, cleanMsg);
        }
      });
    }

    // Execute automation
    await this.runAutomation();
  }

  async runAutomation() {
    if (!this.player) return;

    // 1. Auto allocation of stats
    if (this.settings.autoStats && this.player.stat_pts > 0) {
      const targetStat = this.settings.statsPriority.find(s => s === 'str' || s === 'agi' || s === 'vit' || s === 'intel' || s === 'dex' || s === 'luk');
      if (targetStat) {
        const amount = this.player.stat_pts;
        this.addLog('SYSTEM', `⚡ [Tự động] Tăng ${amount} điểm vào ${targetStat.toUpperCase()}`);
        try {
          const res = await this.sendRequest('https://ragnalok.online/human/xhrpg_upgrade.php', {
            line_uid: this.line_uid,
            session_token: this.session_token,
            action: 'stat_up',
            param: targetStat,
            amount: amount
          });
          if (res.ok) {
            this.player = res.player;
            this.addLog('SUCCESS', `Tăng điểm ${targetStat.toUpperCase()} thành công`);
          } else {
            this.addLog('WARNING', `Tăng điểm thất bại: ${res.error}`);
          }
        } catch (e) {
          this.addLog('ERROR', `Lỗi tăng điểm: ${e.message}`);
        }
      }
    }

    // 2. Auto upgrading Gear/Armor
    if (this.settings.autoGear && (this.player.armor_lv || 0) < 50) {
      const armLv = this.player.armor_lv || 0;
      const cost = getArmorUpgradeCost(armLv);
      if ((this.player.gold || 0) >= cost.gold && (this.player.stone || 0) >= cost.stone) {
        this.addLog('SYSTEM', `🛡️ [Tự động] Nâng cấp Armor lên Lv.${armLv + 1} (Chi phí: 💰${cost.gold} 🪨${cost.stone})`);
        try {
          const res = await this.sendRequest('https://ragnalok.online/human/xhrpg_upgrade.php', {
            line_uid: this.line_uid,
            session_token: this.session_token,
            action: 'upgrade_armor'
          });
          if (res.ok) {
            this.player = res.player;
            this.addLog('SUCCESS', `Nâng cấp Armor lên Lv.${this.player.armor_lv} thành công`);
          } else {
            this.addLog('WARNING', `Nâng cấp Armor thất bại: ${res.error}`);
          }
        } catch (e) {
          this.addLog('ERROR', `Lỗi nâng cấp Armor: ${e.message}`);
        }
      }
    }

    // 3. Auto upgrading Skills
    if (this.settings.autoSkills && (this.player.skill_pts || 0) > 0) {
      let skills = {};
      try {
        skills = typeof this.player.skills === 'object' ? this.player.skills : JSON.parse(this.player.skills || '{}');
      } catch (err) {}

      const skillToUpgrade = this.settings.skillsPriority.find(skId => {
        const curLv = skills[skId] || 0;
        return curLv < 10 && isSkillUnlocked(skId, this.player.lv || 1, skills);
      });

      if (skillToUpgrade) {
        this.addLog('SYSTEM', `✨ [Tự động] Nâng cấp kỹ năng: ${skillToUpgrade}`);
        try {
          const res = await this.sendRequest('https://ragnalok.online/human/xhrpg_upgrade.php', {
            line_uid: this.line_uid,
            session_token: this.session_token,
            action: 'skill_up',
            skill_id: skillToUpgrade
          });
          if (res.ok) {
            this.player = res.player;
            this.addLog('SUCCESS', `Nâng cấp kỹ năng ${skillToUpgrade} thành công`);
          } else {
            this.addLog('WARNING', `Nâng cấp kỹ năng thất bại: ${res.error}`);
          }
        } catch (e) {
          this.addLog('ERROR', `Lỗi nâng cấp kỹ năng: ${e.message}`);
        }
      }
    }

    // 4. Auto Companions (Cat & Drone)
    if (this.settings.autoCompanion) {
      // Cat upgrade
      const catLv = this.player.cat_lv || 0;
      if (catLv < 30) {
        const cost = getCatUpgradeCost(catLv);
        if ((this.player.gold || 0) >= cost.gold && (this.player.stone || 0) >= cost.stone) {
          this.addLog('SYSTEM', `🐈 [Tự động] Nâng cấp Companion (Cat) lên Lv.${catLv + 1}`);
          try {
            const res = await this.sendRequest('https://ragnalok.online/human/xhrpg_upgrade.php', {
              line_uid: this.line_uid,
              session_token: this.session_token,
              action: 'upgrade_cat'
            });
            if (res.ok) {
              this.player = res.player;
              this.addLog('SUCCESS', `Nâng cấp Cat lên Lv.${this.player.cat_lv} thành công`);
            }
          } catch (e) {}
        }
      }

      // Drone upgrade
      const droneLv = this.player.drone_lv || 0;
      if (droneLv < 30) {
        const cost = getDroneUpgradeCost(droneLv);
        if ((this.player.gold || 0) >= cost.gold && (this.player.copper || 0) >= cost.copper) {
          this.addLog('SYSTEM', `🛸 [Tự động] Nâng cấp Drone lên Lv.${droneLv + 1}`);
          try {
            const res = await this.sendRequest('https://ragnalok.online/human/xhrpg_upgrade.php', {
              line_uid: this.line_uid,
              session_token: this.session_token,
              action: 'upgrade_drone'
            });
            if (res.ok) {
              this.player = res.player;
              this.addLog('SUCCESS', `Nâng cấp Drone lên Lv.${this.player.drone_lv} thành công`);
            }
          } catch (e) {}
        }
      }
    }

    // 5. Auto Mines management
    if (this.settings.autoMines && (this.player.house_lv || 0) >= 20) {
      const MINE_UNLOCK = [20, 40, 60, 999, 999, 999];
      let mlv = [], mor = [], mon = [];
      try {
        mlv = Array.isArray(this.player.mine_lv) ? this.player.mine_lv : JSON.parse(this.player.mine_lv || '[]');
        mor = Array.isArray(this.player.mine_ore) ? this.player.mine_ore : JSON.parse(this.player.mine_ore || '[]');
        mon = Array.isArray(this.player.mine_on) ? this.player.mine_on : JSON.parse(this.player.mine_on || '[]');
      } catch (err) {}

      // Check premium miner
      const hasPremMiner = (parseInt(this.player.premium_miner_expires) || 0) > Math.floor(Date.now() / 1000);
      if (hasPremMiner) {
        MINE_UNLOCK[3] = 20; // Unlock 4th slot at house_lv 20 with premium
      }

      for (let s = 0; s < 6; s++) {
        const unlock = MINE_UNLOCK[s];
        if (unlock >= 999 || (this.player.house_lv || 0) < unlock) continue;

        const level = mlv[s] | 0;
        const ore = mor[s] || '';
        const on = (mon[s] ?? 1) ? 1 : 0;

        // A. Build Mine
        if (level < 1) {
          const cost = getMineUpgradeCost(0);
          if ((this.player.gold || 0) >= cost.gold && (this.player.wood || 0) >= cost.wood && (this.player.stone || 0) >= cost.stone) {
            const selectOre = this.settings.defaultOre || 'stone';
            this.addLog('SYSTEM', `⛏️ [Tự động] Xây dựng mỏ khai thác tại ô ${s + 1} (${selectOre})`);
            try {
              const res = await this.sendRequest('https://ragnalok.online/human/xhrpg_upgrade.php', {
                line_uid: this.line_uid,
                session_token: this.session_token,
                action: 'mine_build',
                slot: s,
                ore: selectOre
              });
              if (res.player) {
                this.player = res.player;
                this.addLog('SUCCESS', `Xây dựng mỏ khai thác ô ${s + 1} thành công`);
              }
            } catch (e) {}
            break; // Do one mine action per poll
          }
        }
        // B. Upgrade Mine
        else if (level < 100 && level < (this.player.house_lv || 0)) {
          const cost = getMineUpgradeCost(level);
          if ((this.player.gold || 0) >= cost.gold && 
              (this.player.wood || 0) >= cost.wood && 
              (this.player.stone || 0) >= cost.stone &&
              (this.player.iron || 0) >= cost.iron &&
              (this.player.copper || 0) >= cost.copper) {
            
            this.addLog('SYSTEM', `⛏️ [Tự động] Nâng cấp mỏ khai thác ô ${s + 1} lên Lv.${level + 1}`);
            try {
              const res = await this.sendRequest('https://ragnalok.online/human/xhrpg_upgrade.php', {
                line_uid: this.line_uid,
                session_token: this.session_token,
                action: 'mine_up',
                slot: s
              });
              if (res.player) {
                this.player = res.player;
                this.addLog('SUCCESS', `Nâng cấp mỏ khai thác ô ${s + 1} thành công`);
              }
            } catch (e) {}
            break;
          }
        }
        // C. Toggle Mine On if disabled
        else if (level >= 1 && !on) {
          this.addLog('SYSTEM', `⛏️ [Tự động] Bật hoạt động mỏ khai thác ô ${s + 1}`);
          try {
            const res = await this.sendRequest('https://ragnalok.online/human/xhrpg_upgrade.php', {
              line_uid: this.line_uid,
              session_token: this.session_token,
              action: 'mine_toggle',
              slot: s
            });
            if (res.player) {
              this.player = res.player;
              this.addLog('SUCCESS', `Mỏ ô ${s + 1} hoạt động trở lại`);
            }
          } catch (e) {}
          break;
        }
      }
    }

    // 6. Auto Map Warp
    if (this.settings.autoMap && this.player.map !== this.settings.targetMap) {
      const targetMapId = parseInt(this.settings.targetMap) || 1;
      const mapDef = MAP_DEFS.find(m => m.id === targetMapId);
      if (mapDef && (this.player.lv || 1) >= mapDef.req) {
        this.addLog('SYSTEM', `🗺️ [Tự động] Di chuyển sang bản đồ: ${mapDef.name}`);
        try {
          const res = await this.sendRequest('https://ragnalok.online/human/xhrpg_warp.php', {
            line_uid: this.line_uid,
            session_token: this.session_token,
            target_map: targetMapId
          });
          if (res && res.ok) {
            this.player = res.player;
            this.addLog('SUCCESS', `Di chuyển sang bản đồ ${targetMapId} thành công`);
          } else {
            this.addLog('WARNING', `Di chuyển bản đồ thất bại: ${res.error || 'Lỗi không xác định'}`);
          }
        } catch (e) {
          this.addLog('ERROR', `Lỗi di chuyển bản đồ: ${e.message}`);
        }
      }
    }

    // 7. Auto Arena Mode
    if (this.settings.autoArena && this.pollCount % 150 === 0) {
      try {
        const info = await this.sendRequest('https://ragnalok.online/human/xhrpg_arena.php', {
          line_uid: this.line_uid,
          session_token: this.session_token,
          action: 'info'
        });
        if (info && info.ok && (info.free_runs || 0) > 0 && !info.in_arena) {
          const wonMonsters = (info.monsters || []).filter(m => m.won);
          if (wonMonsters.length > 0) {
            const target = wonMonsters.sort((a, b) => b.lv - a.lv)[0];
            this.addLog('SYSTEM', `🏟️ [Auto Arena] Thực hiện Skip Boss: ${target.name} (Lv.${target.lv})`);
            const skipRes = await this.sendRequest('https://ragnalok.online/human/xhrpg_arena.php', {
              line_uid: this.line_uid,
              session_token: this.session_token,
              action: 'skip',
              mid: target.mid,
              pay: 'g',
              count: 1
            });
            if (skipRes && skipRes.msg) {
              this.addLog('SUCCESS', `Skip Đấu trường thành công: ${skipRes.msg}`);
            }
          } else {
            const fightable = (info.monsters || []).filter(m => (this.player.lv || 1) >= m.lv);
            if (fightable.length > 0) {
              const target = fightable.sort((a, b) => a.lv - b.lv)[0];
              this.addLog('SYSTEM', `🏟️ [Auto Arena] Vào khiếu chiến Đấu trường Boss: ${target.name} (Lv.${target.lv})`);
              const enterRes = await this.sendRequest('https://ragnalok.online/human/xhrpg_arena.php', {
                line_uid: this.line_uid,
                session_token: this.session_token,
                action: 'enter',
                mid: target.mid,
                pay: 'g',
                count: 1
              });
              if (enterRes && enterRes.msg) {
                this.addLog('SUCCESS', `Vào Đấu trường thành công: ${enterRes.msg}`);
              }
            }
          }
        }
      } catch (err) {
        console.error(`Auto Arena error for ${this.name}:`, err);
      }
    }
  }
}

// Initialize active bots if run directly
if (require.main === module) {
  const accounts = loadAccounts();
  accounts.forEach(acc => {
    const instance = new BotInstance(acc);
    botInstances[acc.line_uid] = instance;
    instance.start();
  });
}

// API Routes
app.get('/api/accounts', (req, res) => {
  const list = Object.values(botInstances).map(bot => ({
    line_uid: bot.line_uid,
    session_token: bot.session_token,
    name: bot.name,
    status: bot.status,
    clientActive: !!(bot.lastClientActive && (Date.now() - bot.lastClientActive < 12000)),
    error: bot.error,
    lastUpdate: bot.lastUpdate,
    settings: bot.settings,
    spots: bot.spots || null,
    player: bot.player ? {
      lv: bot.player.lv,
      hp: bot.player.hp,
      hp_max: bot.player.hp_max,
      gold: bot.player.gold,
      wood: bot.player.wood,
      stone: bot.player.stone,
      iron: bot.player.iron,
      copper: bot.player.copper,
      herb: bot.player.herb,
      x: bot.player.x,
      y: bot.player.y,
      map: bot.player.map,
      armor_lv: bot.player.armor_lv,
      stat_pts: bot.player.stat_pts,
      skill_pts: bot.player.skill_pts,
      mine_lv: bot.player.mine_lv,
      house_lv: bot.player.house_lv,
      house_energy: bot.player.house_energy
    } : null
  }));
  res.json(list);
});

// Add account
app.post('/api/accounts', async (req, res) => {
  const { name, line_uid, session_token } = req.body;
  if (!name || !line_uid || !session_token) {
    return res.status(400).json({ error: 'Thiếu thông tin (Name, Line UID, Session Token)' });
  }

  if (botInstances[line_uid]) {
    return res.status(400).json({ error: 'Line UID này đã tồn tại trong danh sách' });
  }

  // Create temporary bot to test credentials
  const tempBot = new BotInstance({ name, line_uid, session_token });
  try {
    // Perform test request
    const check = await tempBot.sendRequest('https://ragnalok.online/human/xhrpg_game.php', {
      line_uid,
      session_token,
      act: 0,
      full: 0,
      bot: 1,
      lang: 'vi',
      have_static: 1
    });

    if (!check.ok) {
      return res.status(400).json({ error: check.error || 'Sai thông tin đăng nhập' });
    }

    // Save to file
    const currentAccounts = loadAccounts();
    const newAcc = {
      name,
      line_uid,
      session_token,
      settings: tempBot.settings
    };
    currentAccounts.push(newAcc);
    saveAccounts(currentAccounts);

    // Initialize bot instance
    botInstances[line_uid] = tempBot;
    tempBot.player = check.player;
    tempBot.start();

    res.json({ success: true, account: newAcc });
  } catch (err) {
    res.status(400).json({ error: `Không thể kết nối đến máy chủ game: ${err.message}` });
  }
});

// Update settings or credentials
app.put('/api/accounts/:line_uid', async (req, res) => {
  const { line_uid } = req.params;
  const bot = botInstances[line_uid];
  if (!bot) {
    return res.status(404).json({ error: 'Tài khoản không tìm thấy' });
  }

  const { session_token, name, ...settings } = req.body;

  try {
    if (session_token && session_token !== bot.session_token) {
      // Validate the new session token
      const check = await bot.sendRequest('https://ragnalok.online/human/xhrpg_game.php', {
        line_uid,
        session_token,
        act: 0,
        full: 0,
        bot: 1,
        lang: 'vi',
        have_static: 1
      });

      if (!check.ok) {
        return res.status(400).json({ error: check.error || 'Sai Session Token mới' });
      }

      bot.session_token = session_token;
      bot.player = check.player;
      bot.error = null;
      bot.addLog('SYSTEM', 'Đã cập nhật Session Token mới thành công');
      
      // Auto-restart if stopped/failed
      if (bot.status !== 'running') {
        bot.start();
      }
    }

    if (name !== undefined) {
      bot.name = name;
    }

    if (Object.keys(settings).length > 0) {
      bot.updateSettings(settings);
    }

    // Update in file
    const currentAccounts = loadAccounts();
    const index = currentAccounts.findIndex(acc => acc.line_uid === line_uid);
    if (index !== -1) {
      currentAccounts[index].session_token = bot.session_token;
      currentAccounts[index].name = bot.name;
      currentAccounts[index].settings = bot.settings;
      saveAccounts(currentAccounts);
    }

    res.json({ success: true, settings: bot.settings, session_token: bot.session_token, name: bot.name });
  } catch (err) {
    res.status(400).json({ error: `Không thể kết nối đến máy chủ game: ${err.message}` });
  }
});

// Delete account
app.delete('/api/accounts/:line_uid', (req, res) => {
  const { line_uid } = req.params;
  const bot = botInstances[line_uid];
  if (!bot) {
    return res.status(404).json({ error: 'Tài khoản không tìm thấy' });
  }

  bot.stop();
  delete botInstances[line_uid];

  // Remove from file
  const currentAccounts = loadAccounts();
  const filtered = currentAccounts.filter(acc => acc.line_uid !== line_uid);
  saveAccounts(filtered);

  res.json({ success: true });
});

// Start bot loop
app.post('/api/accounts/:line_uid/start', (req, res) => {
  const { line_uid } = req.params;
  const bot = botInstances[line_uid];
  if (!bot) {
    return res.status(404).json({ error: 'Tài khoản không tìm thấy' });
  }
  bot.start();
  res.json({ success: true, status: bot.status });
});

// Stop bot loop
app.post('/api/accounts/:line_uid/stop', (req, res) => {
  const { line_uid } = req.params;
  const bot = botInstances[line_uid];
  if (!bot) {
    return res.status(404).json({ error: 'Tài khoản không tìm thấy' });
  }
  bot.stop();
  res.json({ success: true, status: bot.status });
});

// Get logs
app.get('/api/accounts/:line_uid/logs', (req, res) => {
  const { line_uid } = req.params;
  const bot = botInstances[line_uid];
  if (!bot) {
    return res.status(404).json({ error: 'Tài khoản không tìm thấy' });
  }
  res.json(bot.logs);
});

// Get detailed full player state
app.get('/api/accounts/:line_uid/status', (req, res) => {
  const { line_uid } = req.params;
  const bot = botInstances[line_uid];
  if (!bot) {
    return res.status(404).json({ error: 'Tài khoản không tìm thấy' });
  }
  res.json({
    status: bot.status,
    player: bot.player,
    error: bot.error,
    lastUpdate: bot.lastUpdate
  });
});

// Trigger manual action
app.post('/api/accounts/:line_uid/action', async (req, res) => {
  const { line_uid } = req.params;
  const { action, param, extra } = req.body;
  const bot = botInstances[line_uid];
  if (!bot) {
    return res.status(404).json({ error: 'Tài khoản không tìm thấy' });
  }

  try {
    let payload = {
      line_uid: bot.line_uid,
      session_token: bot.session_token,
      action
    };
    if (param !== undefined) payload.param = param;
    if (extra && typeof extra === 'object') {
      payload = { ...payload, ...extra };
    }

    let url = 'https://ragnalok.online/human/xhrpg_upgrade.php';
    if (action === 'warp') {
      url = 'https://ragnalok.online/human/xhrpg_warp.php';
      delete payload.action;
      if (param !== undefined) {
        payload.target_map = param;
        delete payload.param;
      } else if (extra && extra.target_map !== undefined) {
        payload.target_map = extra.target_map;
      }
    }

    const response = await bot.sendRequest(url, payload);
    if (response.player) {
      bot.player = response.player;
    }
    
    if (response.msg) {
      bot.addLog('ACTION', response.msg);
    } else if (response.error) {
      bot.addLog('ERROR', `Thao tác thất bại: ${response.error}`);
    }

    res.json(response);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Proxy helper function
async function proxyRequest(req, res, targetUrl) {
  const headers = {
    'content-type': req.headers['content-type'] || 'application/x-www-form-urlencoded; charset=UTF-8',
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'accept': '*/*',
    'origin': 'https://ragnalok.online',
    'referer': 'https://ragnalok.online/human/',
    'connection': 'keep-alive'
  };

  try {
    let body = null;
    if (req.method === 'POST') {
      body = new URLSearchParams(req.body).toString();
    }

    const response = await fetch(targetUrl, {
      method: req.method,
      headers: headers,
      body: body,
      dispatcher: gameAgent
    });

    res.status(response.status);
    res.setHeader('content-type', response.headers.get('content-type') || 'application/json');

    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('image') || contentType.includes('audio') || contentType.includes('font') || contentType.includes('octet-stream')) {
      const buffer = await response.arrayBuffer();
      res.send(Buffer.from(buffer));
    } else {
      const text = await response.text();
      res.send(text);
    }
  } catch (err) {
    console.error(`Proxy error for ${targetUrl}:`, err);
    res.status(500).json({ error: `Proxy error: ${err.message}` });
  }
}

// Local game client routes
app.get('/play', (req, res) => {
  res.sendFile(path.join(__dirname, 'play.html'));
});

app.get('/js/xhrpg_canvas.js', (req, res) => {
  res.set({
    'Cache-Control': 'public, max-age=86400',
    'ETag': 'xhrpg-canvas-v1'
  });
  res.sendFile(path.join(__dirname, 'xhrpg_canvas.js'));
});

app.get('/js/xhrpg_lang_vi.js', (req, res) => {
  res.set({
    'Cache-Control': 'public, max-age=86400',
    'ETag': 'xhrpg-lang-vi-v1'
  });
  res.sendFile(path.join(__dirname, 'xhrpg_lang_vi.js'));
});

app.get('/js/jquery-3.6.0.min.js', (req, res) => {
  res.set({
    'Cache-Control': 'public, max-age=31536000',
    'ETag': 'jquery-3.6.0-v1'
  });
  res.sendFile(path.join(__dirname, 'jquery-3.6.0.min.js'));
});

app.get('/js/sdk.js', (req, res) => {
  res.set({
    'Cache-Control': 'public, max-age=86400',
    'ETag': 'sdk-v1'
  });
  res.sendFile(path.join(__dirname, 'sdk.js'));
});

app.get('/css/xhrpg_style.css', (req, res) => {
  res.set({
    'Cache-Control': 'public, max-age=86400',
    'ETag': 'xhrpg-style-v1'
  });
  res.sendFile(path.join(__dirname, 'xhrpg_style.css'));
});

// Proxy PHP endpoints
app.all('/xhrpg_*.php', async (req, res) => {
  const targetUrl = `https://ragnalok.online/human${req.originalUrl}`;
  
  // Track client activity to pause bot loop
  const uid = req.body.line_uid || req.query.line_uid;
  if (uid && botInstances[uid]) {
    botInstances[uid].lastClientActive = Date.now();
  }
  
  const startTime = Date.now();
  console.log(`[Proxy Req Start] ${req.method} ${req.originalUrl} | uid: ${uid || 'N/A'}`);
  try {
    await proxyRequest(req, res, targetUrl);
    console.log(`[Proxy Req Success] ${req.method} ${req.originalUrl} | Time: ${Date.now() - startTime}ms`);
  } catch (err) {
    console.log(`[Proxy Req Error] ${req.method} ${req.originalUrl} | Error: ${err.message} | Time: ${Date.now() - startTime}ms`);
  }
});

// Redirect assets directly to the official game CDN to prevent proxy lag and connection queuing
app.all('/assets/*', (req, res) => {
  console.log(`[Redirect Asset] ${req.originalUrl}`);
  res.redirect(`https://ragnalok.online/human${req.originalUrl}`);
});

// Redirect styles directly to the official game CDN to prevent proxy lag and connection queuing
app.all('/css/*', (req, res) => {
  console.log(`[Redirect CSS] ${req.originalUrl}`);
  res.redirect(`https://ragnalok.online/human${req.originalUrl}`);
});

// Serve public static folder fallback
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start Express Server if run directly
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`===============================================`);
    console.log(`🚀 Ragnalok Headless Dashboard running at:`);
    console.log(`👉 http://localhost:${PORT}`);
    console.log(`===============================================`);
  });
}

module.exports = {
  tierGold,
  tierRes,
  _upgCostMult,
  getArmorUpgradeCost,
  getCatUpgradeCost,
  getDroneUpgradeCost,
  getMineUpgradeCost
};
