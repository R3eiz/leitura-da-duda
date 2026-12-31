// Liga as telas do Leitura da Duda ao Supabase: login, dados e capas.
(() => {
  const C = window.ESTANTE || {}, T = "estante_docs";
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  if (navigator.serviceWorker) {
    const had = !!navigator.serviceWorker.controller; let novo = false;
    const troca = () => { if (novo && !document.querySelector("dialog[open]") && !document.activeElement?.matches?.("input,textarea,[contenteditable=true]")) { novo = false; location.reload(); } };
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((r) => {
      const ver = () => { if (!document.hidden) { r?.update().catch(() => {}); troca(); } };
      document.addEventListener("visibilitychange", ver); setInterval(ver, 60000);
    }).catch(console.error);
    // Versão nova instalada: recarrega sozinho, sem interromper quem está digitando.
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (had) { novo = true; troca(); } });
    navigator.serviceWorker.addEventListener("message", (e) => { if (e.data?.hash) location.hash = e.data.hash; });
  }
  let install = null;
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); install = e; app.onchange?.(); });
  addEventListener("appinstalled", () => { install = null; app.onchange?.(); });
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const alone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

  const sb = C.url && C.key ? supabase.createClient(C.url, C.key, { auth: { storageKey: "estante.auth", persistSession: true, autoRefreshToken: true } }) : null;
  let uid = null;

  /* ---- entrar ---- */
  function screen() {
    return new Promise((done) => {
      const d = document.createElement("div");
      d.id = "entrar";
      d.innerHTML = `<style>#entrar{position:fixed;inset:0;z-index:50;display:grid;place-items:center;padding:24px;--liq:#ffa347;background:linear-gradient(160deg,#3a2418,#14121f)}#entrar form{width:min(360px,100%);display:grid;gap:14px}#entrar img{width:84px;border-radius:20px;margin-bottom:6px}#entrar label{display:grid;gap:6px;font-size:14px;color:var(--mute)}#entrar p{min-height:22px;font-size:15px;color:var(--bad)}</style><form><img src="icon-192.png" alt=""><h1>Leitura da Duda</h1><label>E-mail<input id="en-mail" type="email" autocomplete="username" autocapitalize="none" required></label><label>Senha<input id="en-senha" type="password" autocomplete="current-password" required></label><button class="go">Entrar</button><p role="alert"></p></form>`;
      document.body.append(d);
      const f = d.querySelector("form"), p = d.querySelector("p"), b = d.querySelector("button");
      if (!sb) { p.textContent = "O endereço do banco ainda não foi configurado."; b.disabled = true; return; }
      f.onsubmit = async (e) => {
        e.preventDefault(); b.disabled = true; p.textContent = "";
        const { data, error } = await sb.auth.signInWithPassword({ email: f.elements[0].value.trim(), password: f.elements[1].value });
        b.disabled = false;
        if (error) { p.textContent = error.status === 400 ? "E-mail ou senha não conferem." : "Não consegui entrar. Confira a internet e tente de novo."; return; }
        d.remove(); done(data.user.id);
      };
    });
  }
  const ready = (async () => {
    if (!sb) return screen();
    uid = get("estante.uid");
    const sess = sb.auth.getSession().then((x) => x.data.session, () => null);
    // Quem já entrou neste aparelho abre na hora; o acesso é conferido em seguida, sem travar a tela.
    if (uid && (get("estante.docs." + uid) || []).length) {
      sess.then(async (s) => { if (!s && navigator.onLine) { const id = await screen(); put("estante.uid", id); location.reload(); } });
      return uid;
    }
    const s = await sess;
    uid = s?.user.id || uid;
    if (!s && navigator.onLine) uid = await screen();
    else if (!uid) uid = await screen();
    navigator.storage?.persist?.().catch(() => {}); // pede para o aparelho não apagar o que está guardado
    put("estante.uid", uid);
    return uid;
  })();

  /* ---- capas ---- */
  // Cada capa fica guardada no aparelho: só é baixada uma vez.
  const COF = "estante-capas", urls = new Map(), going = new Set(), kF = () => "estante.capas.fila." + uid;
  const cov = (id) => new URL("capa/" + id, location.href.split(/[?#]/)[0]).href, okId = (i) => i && /^[\w-]+$/.test(i);
  const box_ = async () => { try { return await caches.open(COF); } catch { return null; } };
  window.blobUrl = (id) => urls.get(id) || "";
  const shown = (id, blob) => { urls.set(id, URL.createObjectURL(blob)); document.querySelectorAll("img[data-cv]").forEach((i) => { if (i.dataset.cv === id) i.src = urls.get(id); }); dispatchEvent(new Event('capa')); };
  const need = (ids) => [...new Set(ids)].filter((i) => okId(i) && !urls.has(i));
  async function local(ids) { const L = need(ids); if (!L.length) return; const c = await box_(); if (c) await Promise.all(L.map(async (i) => { const r = await c.match(cov(i)); if (r) shown(i, await r.blob()); })); }
  async function remote(ids) {
    const L = need(ids).filter((i) => !going.has(i)); if (!L.length) return;
    L.forEach((i) => going.add(i));
    try {
      const { data } = await sb.storage.from("estante-capas").createSignedUrls(L.map((i) => `${uid}/${i}.jpg`), 3600), c = await box_();
      await Promise.all((data || []).map(async (x, n) => { if (!x.signedUrl) return; const r = await fetch(x.signedUrl); if (!r.ok) return; const b = await r.blob(); await c?.put(cov(L[n]), new Response(b)).catch(() => {}); shown(L[n], b); }));
    } catch (e) { console.warn(e); } finally { L.forEach((i) => going.delete(i)); }
  }
  // Envio em segundo plano: a capa aparece na hora e sobe quando houver internet.
  let sending = false;
  async function sendCovers() {
    if (sending) return; sending = true;
    try {
      for (const id of get(kF()) || []) {
        const r = await (await box_())?.match(cov(id)), b = r && (await r.blob());
        if (b) { const { error } = await sb.storage.from("estante-capas").upload(`${uid}/${id}.jpg`, b, { contentType: b.type || "image/jpeg", upsert: true }); if (error) throw error; }
        put(kF(), (get(kF()) || []).filter((x) => x !== id));
      }
    } catch (e) { console.warn("capa na fila", e); } finally { sending = false; }
  }
  const assets = {
    async upload(blob) {
      const id = crypto.randomUUID(), c = await box_();
      let kept = false; try { await c.put(cov(id), new Response(blob, { headers: { "Content-Type": blob.type || "image/jpeg" } })); kept = true; } catch {}
      if (kept) { put(kF(), [...(get(kF()) || []), id]); sendCovers(); }
      else { const { error } = await sb.storage.from("estante-capas").upload(`${uid}/${id}.jpg`, blob, { contentType: blob.type || "image/jpeg" }); if (error) throw error; }
      shown(id, blob);
      return { id };
    },
  };

  /* ---- dados: um registro por item, com fila para quando não há internet ---- */
  let docs = new Map(), box = [], cb = null, writes = 0, flushing = null;
  const kC = () => "estante.docs." + uid, kB = () => "estante.fila." + uid;
  const keep = () => { put(kC(), [...docs]); put(kB(), box); };
  async function emit() {
    const cv = [...docs.values()].flatMap((d) => [d.cover, ...(Array.isArray(d.imgs) ? d.imgs : [])]);
    await local(cv).catch(() => {});
    const L = [...docs];
    cb?.({ metadata: { fromCache: false }, docs: L.map(([id, v]) => ({ id, exists: true, data: () => v })) });
    remote(cv);
  }
  async function load() {
    for (let round = 0; round < 4; round++) {
      const w = writes, all = [];
      for (let i = 0; ; i += 1000) {
        const { data, error } = await sb.from(T).select("id,data").eq("user_id", uid).order("id").range(i, i + 999);
        if (error) throw error;
        all.push(...data);
        if (data.length < 1000) break;
      }
      if (w !== writes) continue; // algo foi salvo enquanto carregava: lê de novo
      const m = new Map(all.map((r) => [r.id, r.data]));
      for (const b of box) b.data ? m.set(b.id, b.data) : m.delete(b.id);
      const same = JSON.stringify([...m].sort()) === JSON.stringify([...docs].sort());
      docs = m; keep();
      return !same;
    }
  }
  let so1 = false, voo = 1; // voo: quantos itens do começo da fila estão sendo enviados agora
  const flush = () => (flushing ||= (async () => {
    await null; // sem isto, com a fila vazia, o fim rodaria antes de guardar a promessa e travaria os envios
    try {
      while (box.length) {
        const b = box[0], L = [];
        while (L.length < 40 && box[L.length]?.data && !so1) L.push(box[L.length]);
        voo = L.length || 1;
        const r = L.length > 1
          ? await sb.from(T).upsert(L.map((x) => ({ user_id: uid, id: x.id, data: x.data, updated_at: new Date().toISOString() })))
          : b.data
          ? await sb.from(T).upsert({ user_id: uid, id: b.id, data: b.data, updated_at: new Date().toISOString() })
          : await sb.from(T).delete().eq("user_id", uid).eq("id", b.id);
        if (r.error) {
          if (!r.status || r.status >= 500 || r.status === 401) return; // sem internet ou fora do ar: fica na fila
          if (L.length > 1) { so1 = true; continue; } // um item com problema não derruba os outros: vai um por um
          box.shift(); keep(); throw r.error;
        }
        writes++; const F_ = L.length > 1 ? L : [b]; box = box.filter((x) => !F_.includes(x)); keep();
      }
    } finally { flushing = null; so1 = false; voo = 1; }
  })());
  async function write(id, data) {
    writes++;
    data ? docs.set(id, data) : docs.delete(id);
    const i = box.findIndex((b, n) => b.id === id && !(n < voo && flushing));
    if (i >= 0) box.splice(i, 1);
    box.push({ id, data }); keep();
    await flush();
    if (box.length && navigator.onLine && !flushing) await flush();
  }
  const refresh = async () => { if (!cb || !uid || document.hidden) return; try { sendCovers(); await flush(); if (await load()) await emit(); } catch (e) { console.warn(e); } };
  const last = (p) => p.split("/").pop();
  const db = {
    doc: (p) => ({ set: (v) => write(last(p), JSON.parse(JSON.stringify(v))), delete: () => write(last(p), null) }),
    collection: () => ({
      onSnapshot(f) {
        cb = f;
        docs = new Map(get(kC()) || []); box = get(kB()) || [];
        const wait = () => new Promise((_, no) => setTimeout(() => no(Error("tempo")), docs.size ? 4000 : 15000));
        const quick = docs.size ? emit() : null; // mostra já o que está no aparelho
        const first = () => Promise.race([flush().then(load), wait()]).then((ch) => { if (ch || !quick) return emit(); }, (e) => { console.warn(e); if (!docs.size) setTimeout(first, 5000); }); // sem dados e sem rede: nunca mostra vazio como se fosse verdade
        first(); sendCovers();
        document.addEventListener("visibilitychange", refresh); addEventListener("online", refresh); setInterval(refresh, 60000);
      },
    }),
  };

  const app = {
    onchange: null,
    // Grava só se ainda não existir no servidor. Dois aparelhos ao mesmo tempo: vale o primeiro, e o outro recebe o que já está lá.
    async unico(id, data) {
      const { error } = await sb.from(T).insert({ user_id: uid, id, data, updated_at: new Date().toISOString() });
      if (error && error.code !== "23505") throw error;
      if (!error) { writes++; docs.set(id, data); keep(); } else { box = box.filter((b) => b.id !== id); await load(); }
      await emit();
      return !error;
    },
    async puxa() { await flush(); if (await load()) await emit(); },
    canInstall: () => !!install, ios, alone,
    async install() { const p = install; install = null; if (p) { p.prompt(); await p.userChoice.catch(() => {}); } app.onchange?.(); },
    async state() { return "sem"; }, // sem avisos na tela bloqueada nesta versão
    // A pessoa troca a própria senha; ninguém mais fica sabendo.
    async senha(nova) {
      const { error } = await sb.auth.updateUser({ password: nova });
      if (error) throw Error(/same|different/i.test(error.message) ? "Escolha uma senha diferente da atual." : /reauth|recent/i.test(error.message) ? "Saia, entre de novo e troque a senha logo em seguida." : /weak|least|short/i.test(error.message) ? "Escolha uma senha mais forte." : "Não consegui trocar a senha. Confira a internet e tente de novo.");
    },
    async logout() {
      if (box.length) await flush().catch(() => {});
      if (box.length) throw Error("Ainda há alterações para enviar. Conecte à internet antes de sair.");
      await sb.auth.signOut();
      await caches.delete(COF).catch(() => {});
      ["estante.uid", kC(), kB(), kF()].forEach((k) => localStorage.removeItem(k));
      location.reload();
    },
  };
  window.EstanteApp = app;
  window.claude = { use: async (n) => { await ready; return { db, assets, user: { id: async () => uid } }[n] || null; } };
})();
