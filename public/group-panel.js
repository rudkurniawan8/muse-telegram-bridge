const $ = id => document.getElementById(id);
const node = (tag, text, className = "") => {
  const item = document.createElement(tag);
  item.textContent = text;
  item.className = className;
  return item;
};
const roles = {
  creator: "Pemilik grup", administrator: "Admin", member: "Anggota biasa", restricted: "Anggota terbatas",
  left: "Sudah keluar", kicked: "Sudah dikeluarkan", unknown: "belum terdeteksi", unavailable: "Tidak bisa diakses",
};
const actions = { delete:"Hapus pesan ini", mute:"Mute 1 jam", ban:"Ban pengirim" };
export const groupName = g => g.title || "Grup " + g.chat_id;

export function choice(value, name, checked, detail) {
  const label = node("label", "", "choice");
  const input = node("input", "");
  input.type = "checkbox";
  input.value = value;
  input.checked = Boolean(checked);
  const title = node("span", name);
  title.append(node("small", detail));
  label.append(input, title);
  return label;
}

export function groupPanel({ api, action, notice, canLeave, show, markDirty, access, revealSelection }) {
  let state, group, mode, scanning = false;
  const selected = () => Array.from($("speakers").querySelectorAll("input:checked"), el => el.value);
  const membership = bot => state.memberships.find(b => b.chat_id === group.chat_id && b.bot_id === bot);
  const participates = (m, g) => m.shared_groups.includes(String(g.chat_id));
  const currentMode = g => g.turns ? "auto" : state.muses.some(m => participates(m, g)) ? "context" : "solo";
  const checkedActions = () => Array.from($("guardActions").querySelectorAll("input:checked"), el => el.value);

  function view(name) {
    for (const tab of $("groupTabs").children) tab.setAttribute("aria-pressed", String(tab.dataset.view === name));
    for (const section of document.querySelectorAll("[data-group]")) section.hidden = section.dataset.group !== name;
    if (name === "guard") loadLog();
  }
  for (const tab of $("groupTabs").children) tab.onclick = () => view(tab.dataset.view);
  $("editRules").onclick = () => { view("rules"); $("groupRules").focus(); };
  $("groupPrompt").oninput = $("groupRules").oninput = markDirty;
  $("ruleTemplate").onclick = () => {
    if ($("groupRules").value && !confirm("Ganti aturan grup saat ini?")) return;
    $("groupRules").value = "Diskusi normal dan berbagi tautan terkait boleh. Promosi order fiktif/judi yang jelas boleh dihapus. Jangan hukum hanya karena pesan berisi tautan, mengutip iklan, atau melaporkan orang lain. Bila ragu, serahkan ke manusia.";
    markDirty();
  };

  async function loadLog() {
    const log = $("modLog");
    const loading = node("p", "Membaca tindakan terakhir…");
    log.replaceChildren(loading);
    $("loadLog").disabled = true;
    let entries;
    try {
      const result = await api("moderation-log", { chat_id: group.chat_id });
      entries = result.entries;
    } catch (error) {
      loading.className = "error";
      loading.textContent = "Catatan gagal dimuat; segarkan dan coba lagi. " + error.message;
      return;
    } finally {
      if (loading.isConnected) $("loadLog").disabled = false;
    }
    if (!loading.isConnected) return;
    const statuses = { success:"Terlaksana", failed:"Gagal", unknown:"Hasil belum pasti" };
    log.replaceChildren(...entries.map(item => {
      const line = node("article", "");
      line.append(node("b", [item.muse_name, actions[item.action], statuses[item.outcome]].join(" · ")),
        node("small", [new Date(item.created*1000).toLocaleString("id-ID"), "Pengguna target " + item.user_id,
          item.actor_id && "Pemberi perintah " + item.actor_id, (item.actor_id ? "Perintah " : "Pesan ") + item.message_id,
          item.target_message_id && "Pesan target " + item.target_message_id].filter(Boolean).join(" · ")),
        node("p", item.reason));
      return line;
    }));
    if (!entries.length) log.append(node("p", "Belum ada catatan tindakan di grup ini."));
  }
  $("loadLog").onclick = loadLog;

  function renderActions(active) {
    const muse = state.muses.find(m => m.id === $("moderator").value);
    $("guardOptions").hidden = !muse;
    $("guardActions").replaceChildren();
    if (!muse) { $("banWarning").hidden = true; return; }
    const rights = membership(muse.bot_id);
    for (const [key, name] of Object.entries(actions)) {
      const missing = key === "delete" ? !rights?.can_delete && "Butuh izin hapus pesan" :
        key === "mute" && group.chat_type !== "supergroup" ? "Hanya supergroup" :
        !rights?.can_restrict && "Butuh izin membatasi anggota";
      const label = choice(key, name, !missing && active.includes(key), missing || "Izin Telegram sudah ada");
      label.querySelector("input").disabled = Boolean(missing);
      $("guardActions").append(label);
    }
    $("banWarning").hidden = !checkedActions().includes("ban");
  }
  function renderGuard(id, active) {
    const full = mode !== "solo" && $("reading").value === "all";
    const select = $("moderator");
    select.replaceChildren(new Option("Matikan moderasi pintar", ""));
    const ids = selected();
    for (const m of state.muses) {
      const info = membership(m.bot_id);
      const reason = !full ? "Semua pesan grup belum aktif" : !ids.includes(m.id) ? "Tidak ikut grup ini" :
        !info?.can_send || !info.read_all || !(info.can_delete || info.can_restrict) ? "Izin admin kurang" : "";
      const bot = state.channels.find(c => c.id === m.bot_id);
      const option = new Option(m.name + " · @" + bot.username + (reason ? " · " + reason : ""), m.id);
      option.disabled = Boolean(reason);
      select.add(option);
    }
    select.value = id || "";
    $("guardHint").textContent = !full ? "Di “Balasan & izin”, pilih balas bebas atau diskusi otomatis dan aktifkan semua pesan grup dulu." :
      "Pilih admin yang ikut grup ini. Setelah memberi izin, segarkan izin dan tulis syarat penanganan di “Prompt & aturan grup”.";
    renderActions(active);
  }
  $("moderator").onchange = () => { renderActions([]); markDirty(); };
  $("guardActions").onchange = () => { $("banWarning").hidden = !checkedActions().includes("ban"); markDirty(); };

  function preview() {
    const ids = selected();
    const members = state.muses.filter(m => ids.includes(m.id));
    $("participants").hidden = mode === "solo";
    $("discussion").hidden = mode !== "auto";
    const full = $("reading").value === "all";
    $("readInfo").textContent = full
      ? "Minimal satu bot harus admin, atau mode privasi dimatikan lalu masuk ulang grup. 20 pesan grup terakhir yang boleh dibaca dalam topik sama disimpan sebagai konteks, maks lihat balik 6 jam. Pesan biasa juga membangunkan asisten; boleh memilih diam. Bot di luar bridge butuh Telegram mengantar pesannya."
      : "Hanya terpicu saat bot di-mention atau dibalas. Obrolan harian anggota lain tidak masuk konteks.";
    for (const button of $("modes").children) button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
    $("sequence").replaceChildren();
    if (mode === "auto" && members.length >= 2) {
      for (let i = 0; i < Number($("turns").value); i++) {
        if (i) $("sequence").append(node("span", "→"));
        $("sequence").append(node("b", members[i % members.length].name));
      }
    }
    let hint = "Di grup, pengguna tetap harus @ atau membalas bot.";
    if (mode !== "solo" && members.length < (mode === "auto" ? 2 : 1)) hint = mode === "auto" ? "Pilih minimal dua asisten." : "Pilih asisten peserta.";
    else if (mode !== "solo" && full && !members.some(m => membership(m.bot_id)?.read_all && membership(m.bot_id)?.can_send)) hint = "Belum ada peserta yang bisa membaca pesan grup biasa dan bicara; beri izin lalu segarkan izin.";
    else if (mode === "auto" && members.some(m => !membership(m.bot_id)?.can_send)) hint = "Segarkan izin dulu, pastikan tiap peserta bisa bicara.";
    else if (mode !== "solo" && full) hint = "Tanpa @; pesan biasa juga memakai kuota Muse.";
    if (group.turns || group.full_chat) hint += " Menyimpan membatalkan tugas balasan yang belum terkirim.";
    $("groupHint").textContent = hint;
    renderGuard($("moderator").value, checkedActions());
  }

  function renderRights() {
    $("botRights").replaceChildren();
    for (const bot of state.channels) {
      const info = membership(bot.id);
      const row = node("div", "", "rightRow");
      const title = node("b", "@" + bot.username);
      title.append(node("small", roles[info?.status] || "Keanggotaan belum pasti"));
      const tags = node("div", "", "tags");
      if (info?.can_send != null && !["left", "kicked"].includes(info.status)) {
        for (const [key, yes, no] of [["can_send","Bisa bicara","Mute"],["can_photo","Gambar","Gambar dilarang"],
          ["can_document","Dokumen","Dokumen dilarang"],["read_all","Bisa baca pesan grup biasa","Mode privasi"]]) {
          tags.append(node("span", info[key] ? yes : no, info[key] ? "allowed" : ""));
        }
        if (info.can_delete) tags.append(node("span", "Bisa hapus pesan", "allowed"));
        if (info.can_restrict) tags.append(node("span", "Bisa batasi anggota", "allowed"));
      } else tags.append(node("small", info?.status === "unavailable" ? "Periksa status anggota" : "Belum ada data izin"));
      row.append(title, tags, node("small", info?.checked ? new Date(info.checked * 1000).toLocaleString("id-ID",
        { month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit" }) : "belum disegarkan"));
      $("botRights").append(row);
    }
    if (!state.channels.length) $("botRights").textContent = "Hubungkan bot Telegram dulu.";
  }

  function renderMembers() {
    $("speakers").replaceChildren();
    for (const m of state.muses) {
      const bot = state.channels.find(c => c.id === m.bot_id);
      const unavailable = !m.enabled ? "Jeda" : m.groups_mode === "off" ? "Grup mati" :
        m.groups.length && !m.groups.includes(String(group.chat_id)) ? "Grup ini belum dibuka" : "";
      const label = choice(m.id, m.name, !unavailable && participates(m, group),
        "@" + bot.username + " · " + (unavailable || (m.groups_mode === "list" ? "Whitelist saja" : "Semua grup boleh")));
      label.querySelector("input").disabled = Boolean(unavailable);
      const row = node("div", "", "member");
      row.append(label);
      if (unavailable) {
        const link = node("button", "Atur akses", "link");
        link.onclick = () => access(m);
        row.append(link);
      }
      $("speakers").append(row);
    }
    if (!state.muses.length) $("speakers").textContent = "Buat Muse dulu.";
  }

  function open(g) {
    const hadFocus = $("chatList").contains(document.activeElement);
    group = g;
    show(state);
    $("chatCount").textContent = state.groups.length;
    $("chatList").replaceChildren(...state.groups.map(item => {
      const button = node("button", "");
      const title = node("span", groupName(item));
      const summary = { solo:"Balas mandiri", context:item.full_chat ? "Balas bebas" : "Saling lihat balasan", auto:"Diskusi otomatis" }[currentMode(item)];
      title.append(node("small", summary + (item.moderator_id ? " · moderator terpasang" : "")));
      button.append(title);
      button.setAttribute("aria-current", String(item === g));
      button.onclick = () => { if (!scanning && item !== group && canLeave()) open(item); };
      return button;
    }));
    revealSelection($("chatList"), hadFocus);
    $("emptyGroups").hidden = Boolean(g);
    $("groupDetail").hidden = $("saveGroup").hidden = !g;
    $("findHelp").open = !g;
    $("scanCommands").replaceChildren(...state.channels.filter(c => c.connected).map(c => {
      const command = "/muse_scan@" + c.username;
      const button = node("button", command);
      button.onclick = async () => {
        try { await navigator.clipboard.writeText(command); notice("Perintah tersalin"); }
        catch { notice("Salin perintah manual"); }
      };
      return button;
    }));
    if (!g) return;
    $("chatTitle").textContent = groupName(g);
    $("chatId").textContent = (g.chat_type === "supergroup" ? "Supergroup" : "Grup") + " · ID " + g.chat_id;
    $("groupPrompt").value = g.prompt || "";
    $("groupRules").value = g.rules || "";
    $("modLog").replaceChildren();
    $("turns").value = g.turns || 3;
    mode = currentMode(g);
    $("reading").value = g.full_chat || mode === "solo" ? "all" : "direct";
    renderRights();
    renderMembers();
    preview();
    renderGuard(g.moderator_id, g.actions || []);
    if (!$("guard").hidden) loadLog();
  }

  async function reload(id) {
    state = await api("state");
    open(state.groups.find(g => g.chat_id === id) || state.groups[0]);
  }
  action("myGroups", async () => {
    if (!$("groupPage").hidden || !canLeave()) return;
    await reload(group?.chat_id);
  });
  for (const button of $("modes").children) button.onclick = () => {
    if (mode === button.dataset.mode) return;
    mode = button.dataset.mode;
    markDirty();
    preview();
  };
  $("speakers").onchange = $("turns").onchange = $("reading").onchange = () => { markDirty(); preview(); };

  async function scan(id) {
    if (scanning || !canLeave()) return;
    scanning = true;
    const status = $("scanStatus");
    status.hidden = false;
    status.textContent = "Memeriksa bot terhubung…";
    const locked = ["groupDetail","manualGroup","myMuses","bots","scan","startScan"];
    for (const key of locked) $(key).inert = true;
    try {
      const latest = await api("state");
      const bots = latest.channels.filter(c => c.connected);
      if (!bots.length) { status.textContent = "Hubungkan bot Telegram dulu."; return; }
      const ids = id ? [id] : latest.groups.map(g => g.chat_id);
      let done = 0, failures = 0;
      const found = new Set();
      await Promise.all(bots.map(async bot => {
        if (!id) {
          try { await api("scan", { bot_id: bot.id }); }
          catch { failures++; }
        }
        for (const chat_id of ids) {
          try {
            const result = await api("probe", { chat_id, bot_id: bot.id });
            if (result.found) found.add(chat_id);
          } catch { failures++; }
          status.textContent = "Memeriksa izin bot · " + (++done) + " / " + (bots.length * ids.length);
        }
      }));
      await reload(id ?? group?.chat_id);
      status.textContent = (ids.length ? "Terkonfirmasi bergabung di " + found.size + " grup." : "Belum ada catatan grup; kirim perintah pengenal di bawah di grup.") +
        (failures ? "Ada " + failures + " pemeriksaan gagal; periksa ikatan bot lalu coba lagi." : "");
    } catch (error) {
      status.textContent = "Deteksi grup belum selesai; deteksi ulang.";
      throw error;
    } finally {
      for (const key of locked) $(key).inert = false;
      scanning = false;
    }
  }
  action("scan", () => scan());
  action("startScan", () => scan());
  action("refreshGroup", () => scan(group.chat_id));
  action("manualGroup", () => scan(Number($("manualId").value)), "submit");

  action("saveGroup", async () => {
    const participants = mode === "solo" ? [] : selected();
    if (mode !== "solo" && participants.length < (mode === "auto" ? 2 : 1)) {
      view("chat");
      const next = $("speakers").querySelector("input:enabled:not(:checked),button");
      (next || $("reading")).focus();
      throw new Error(participants.length ? "Diskusi butuh minimal dua asisten" : "Pilih asisten peserta");
    }
    const turns = mode === "auto" ? Number($("turns").value) : 0;
    const full_chat = mode !== "solo" && $("reading").value === "all";
    const prompt = $("groupPrompt").value, rules = $("groupRules").value;
    const moderator_id = $("moderator").value || null;
    const actions = checkedActions();
    if (moderator_id && (!full_chat || !participants.includes(moderator_id))) {
      view("guard");
      $("moderator").focus();
      throw new Error("Asisten jaga harus ikut semua pesan grup; atur peserta atau matikan moderasi pintar");
    }
    if (moderator_id && !rules.trim()) {
      $("editRules").click();
      throw new Error("Tulis aturan grup dan penanganannya dulu");
    }
    if (moderator_id && !actions.length) {
      view("guard");
      ($("guardActions").querySelector("input:enabled") || $("moderator")).focus();
      throw new Error("Pilih tindakan moderasi atau matikan moderasi pintar");
    }
    if (actions.includes("ban") && (moderator_id !== group.moderator_id || !group.actions.includes("ban")) &&
        !confirm("Izinkan Muse ini mem-ban pengirim sendiri? Supergroup juga menghapus riwayat pesan anggota itu, tidak bisa dipulihkan.")) return;
    await api("group", { chat_id: group.chat_id, turns, participants, full_chat, prompt, rules, moderator_id, actions });
    await reload(group.chat_id);
    notice("Pengaturan grup tersimpan");
  });
  $("applyGroup").onclick = () => $("saveGroup").click();
}
