/* =========================================================
   Perto — reprodução e renderização do feed de Reels.
   Recebe callbacks do app principal para manter regras e ações
   de produto/denúncia no fluxo já existente.
========================================================= */

export function createReelsFeed({
  escapeHtml,
  formatMoney,
  getYoutubeId,
  onReport,
  onOpenProduct
}) {
  let observer = null;

  function youtubeCommand(iframe, command) {
    if (!iframe?.contentWindow) return;
    iframe.contentWindow.postMessage(
      JSON.stringify({ event: "command", func: command, args: [] }),
      "https://www.youtube-nocookie.com"
    );
  }

  function montarYoutubeFrame(card) {
    if (card.querySelector("iframe")) return;
    const holder = card.querySelector(".reelYoutubeFrame");
    const id = holder?.dataset.youtubeId;
    if (!holder || !id) return;

    const muted = card.dataset.reelMuted === "true";
    const params = new URLSearchParams({
      autoplay: "1",
      mute: muted ? "1" : "0",
      loop: "1",
      playlist: id,
      controls: "1",
      playsinline: "1",
      rel: "0",
      enablejsapi: "1",
      origin: location.origin
    });
    const iframe = document.createElement("iframe");
    iframe.src = `https://www.youtube-nocookie.com/embed/${id}?${params}`;
    iframe.title = "Vídeo de produto no YouTube";
    iframe.allow = "autoplay; encrypted-media; picture-in-picture; web-share";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    iframe.allowFullscreen = true;
    iframe.loading = "lazy";
    iframe.className = "reelVideo reelYoutubeEmbed";
    holder.appendChild(iframe);
  }

  function render(reels) {
    const feed = document.getElementById("reelsFeed");
    if (!feed) return;

    if (observer) {
      observer.disconnect();
      observer = null;
    }

    const lista = (Array.isArray(reels) ? reels : []).filter(reel =>
      reel.ativo === true &&
      reel.statusModeracao !== "pendente" &&
      reel.statusModeracao !== "bloqueado" &&
      typeof reel.videoUrl === "string" &&
      reel.videoUrl.startsWith("https://")
    );

    if (!lista.length) {
      feed.innerHTML = '<div class="reelsEmpty"><div style="font-size:38px;margin-bottom:8px">🎬</div><strong>Ainda não há vídeos de produtos.</strong><div style="margin-top:6px">Seja o primeiro vendedor a mostrar um produto em ação.</div></div>';
      return;
    }

    feed.innerHTML = lista.map(reel => {
      const produtoNome = reel.produtoNome || "Produto anunciado";
      const preco = Number(reel.produtoPreco) || 0;
      const autor = reel.vendedorNome || "Vendedor do Perto";
      const youtubeId = getYoutubeId(reel.videoUrl);
      const player = youtubeId
        ? `<div class="reelYoutubeFrame" data-youtube-id="${escapeHtml(youtubeId)}"></div>`
        : `<video class="reelVideo" src="${escapeHtml(reel.videoUrl)}" playsinline loop preload="none" aria-label="Vídeo de ${escapeHtml(produtoNome)}"></video>`;

      return `
        <article class="reelCard" data-reel-id="${escapeHtml(reel.id)}" data-reel-muted="false">
          ${player}
          <div class="reelShade"></div>
          <div class="reelTop">
            <span>🎬 ${escapeHtml(autor)}</span>
            <div style="display:flex;gap:7px">
              <button type="button" class="reelReportBtn" data-report-reel="${escapeHtml(reel.id)}" aria-label="Denunciar este Reel" title="Denunciar">⚑ Denunciar</button>
              <button type="button" class="reelMuteBtn" aria-label="Ativar ou desativar áudio">🔊</button>
            </div>
          </div>
          <div class="reelBottom">
            ${reel.legenda ? `<p class="reelCaption">${escapeHtml(reel.legenda)}</p>` : ""}
            <div class="reelProduct">
              <div class="reelProductInfo">
                <strong>${escapeHtml(produtoNome)}</strong>
                <span>${formatMoney(preco)}</span>
              </div>
              <button type="button" class="reelBuyBtn" data-reel-product="${escapeHtml(reel.produtoId || "")}" data-reel-collection="${escapeHtml(reel.produtoColecao || "produtos")}">Ver produto</button>
            </div>
          </div>
        </article>
      `;
    }).join("");

    feed.querySelectorAll("video.reelVideo").forEach(video => {
      video.addEventListener("click", () => {
        if (video.paused) video.play().catch(() => {});
        else video.pause();
      });
    });

    feed.querySelectorAll(".reelReportBtn").forEach(button => {
      button.addEventListener("click", () => onReport(button.dataset.reportReel));
    });

    feed.querySelectorAll(".reelMuteBtn").forEach(button => {
      button.addEventListener("click", () => {
        const card = button.closest(".reelCard");
        const video = card?.querySelector("video.reelVideo");
        const iframe = card?.querySelector("iframe.reelVideo");
        if (!card) return;

        const muted = card.dataset.reelMuted !== "false";
        card.dataset.reelMuted = muted ? "false" : "true";
        if (video) {
          video.muted = !video.muted;
          button.textContent = video.muted ? "🔇" : "🔊";
        } else if (iframe) {
          youtubeCommand(iframe, muted ? "unMute" : "mute");
          button.textContent = muted ? "🔊" : "🔇";
        }
      });
    });

    feed.querySelectorAll("[data-reel-product]").forEach(button => {
      button.addEventListener("click", () => {
        onOpenProduct(button.dataset.reelProduct, button.dataset.reelCollection);
      });
    });

    if ("IntersectionObserver" in window) {
      observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          const card = entry.target;
          const video = card.querySelector("video.reelVideo");
          const iframe = card.querySelector("iframe.reelVideo");

          if (entry.isIntersecting && entry.intersectionRatio >= 0.65) {
            if (card.querySelector(".reelYoutubeFrame")) montarYoutubeFrame(card);
            if (video) video.play().catch(() => {});
            if (iframe) youtubeCommand(iframe, "playVideo");
          } else {
            if (video) video.pause();
            if (iframe) youtubeCommand(iframe, "pauseVideo");
          }
        });
      }, {
        root: feed,
        threshold: [0.2, 0.65, 0.9]
      });

      feed.querySelectorAll(".reelCard").forEach(card => observer.observe(card));
    }
  }

  function stop() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  }

  return Object.freeze({ render, stop });
}

/* =========================================================
   Fluxos de publicação, feed e moderação de Reels.
   As regras existentes são recebidas por dependências do app.
========================================================= */
export function createReelsModule(bridge) {
  const {
    db, firestore, app, storageApi, getCurrentUser, adminUid,
    getProducts, isPublicProduct, openProduct, toast, showAuth,
    openModal, closeModal
  } = bridge;
  const { doc, collection, query, orderBy, getDocs, where, limit, addDoc, serverTimestamp, updateDoc, getDoc } = firestore;
  let reelsCache = [];
  let reelsProductsCache = [];
  let storage = null;
  const renderer = createReelsFeed({
    escapeHtml: bridge.escapeHtml,
    formatMoney: bridge.formatMoney,
    getYoutubeId: obterYoutubeId,
    onReport: denunciarReel,
    onOpenProduct: abrirProdutoDoReel
  });

  function obterYoutubeId(valor) {
    try {
      const url = new URL(String(valor || "").trim());
      if (!["http:", "https:"].includes(url.protocol)) return "";
      let host = url.hostname.toLowerCase();
      if (host.startsWith("www.")) host = host.slice(4);
      if (host.startsWith("m.")) host = host.slice(2);
      if (host === "youtu.be") return url.pathname.split("/").filter(Boolean)[0]?.match(/^[A-Za-z0-9_-]{11}$/)?.[0] || "";
      if (host !== "youtube.com" && host !== "youtube-nocookie.com") return "";
      const partes = url.pathname.split("/").filter(Boolean);
      const id = url.searchParams.get("v") || (["embed", "shorts", "live"].includes(partes[0]) ? partes[1] : "") || "";
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : "";
    } catch {
      return "";
    }
  }

  function millisReel(valor) {
    return valor?.toMillis?.() || new Date(valor || 0).getTime() || 0;
  }

  function renderFeed() {
    renderer.render(reelsCache);
  }

  async function denunciarReel(reelId) {
    const usuario = getCurrentUser();
    if (!usuario) return showAuth("login");
    const reel = reelsCache.find(item => item.id === reelId);
    if (!reel) return toast("Este Reel não está mais disponível.");
    if (reel.vendedorId === usuario.uid) return toast("Você não pode denunciar seu próprio Reel.");
    const motivo = prompt("Por que deseja denunciar este vídeo? Informe o motivo (ex.: conteúdo impróprio, fraude ou direitos autorais):");
    if (motivo === null) return;
    if (!motivo.trim()) return toast("Descreva o motivo da denúncia.");
    try {
      await addDoc(collection(db, "denunciasReels"), {
        reelId,
        vendedorId: reel.vendedorId || "",
        denuncianteId: usuario.uid,
        motivo: motivo.trim().slice(0, 500),
        status: "pendente",
        criadoEm: serverTimestamp()
      });
      toast("Denúncia enviada. A equipe do Perto vai analisar.");
    } catch (erro) {
      console.error("Erro ao denunciar Reel:", erro);
      toast("Não foi possível enviar a denúncia. Tente novamente.");
    }
  }

  async function carregarReelsAdmin() {
    const usuario = getCurrentUser();
    if (!usuario || usuario.uid !== adminUid) return toast("Acesso restrito ao administrador.");
    const area = document.getElementById("adminReelsList");
    if (!area) return;
    area.textContent = "Carregando Reels e denúncias...";
    try {
      const [snapshotReels, snapshotDenuncias] = await Promise.all([
        getDocs(query(collection(db, "reels"), orderBy("criadoEm", "desc"), limit(100))),
        getDocs(query(collection(db, "denunciasReels"), orderBy("criadoEm", "desc"), limit(300)))
      ]);
      const reels = snapshotReels.docs.map(documento => ({ id: documento.id, ...documento.data() }));
      const denuncias = snapshotDenuncias.docs.map(documento => ({ id: documento.id, ...documento.data() }));
      const porReel = new Map();
      denuncias.forEach(denuncia => {
        if (!porReel.has(denuncia.reelId)) porReel.set(denuncia.reelId, []);
        porReel.get(denuncia.reelId).push(denuncia);
      });
      reels.sort((a, b) => {
        const aReportado = porReel.has(a.id);
        const bReportado = porReel.has(b.id);
        if (aReportado !== bReportado) return bReportado - aReportado;
        return millisReel(b.criadoEm) - millisReel(a.criadoEm);
      });
      if (!reels.length) {
        area.textContent = "Não há Reels para revisar.";
        return;
      }
      area.innerHTML = reels.map(reel => {
        const reports = porReel.get(reel.id) || [];
        const estado = reel.statusModeracao || (reel.ativo === true ? "liberado" : "pendente");
        const youtubeId = obterYoutubeId(reel.videoUrl || "");
        const preview = youtubeId
          ? `<a href="https://www.youtube.com/watch?v=${bridge.escapeHtml(youtubeId)}" target="_blank" rel="noopener noreferrer">Abrir vídeo no YouTube ↗</a>`
          : `<video src="${bridge.escapeHtml(reel.videoUrl || "")}" controls playsinline preload="metadata" style="width:100%;max-height:320px;background:#111;border-radius:10px"></video>`;
        return `<article class="adminStoreRow"><div style="display:flex;justify-content:space-between;gap:8px;align-items:start"><strong>${bridge.escapeHtml(reel.produtoNome || "Reel sem produto")}</strong><span style="font-size:11px;font-weight:800;color:${estado === "liberado" ? "#166534" : "#991b1b"}">${bridge.escapeHtml(estado.toUpperCase())}</span></div><p style="font-size:12px;color:#64748b;margin:6px 0">Vendedor: ${bridge.escapeHtml(reel.vendedorNome || reel.vendedorId || "não informado")} · ${reports.length} denúncia(s)</p>${reel.legenda ? `<p style="font-size:13px;margin:7px 0">${bridge.escapeHtml(reel.legenda)}</p>` : ""}<div style="margin:9px 0">${preview}</div>${reports.length ? `<div style="padding:10px;border-radius:10px;background:#fff7ed;margin:8px 0"><strong>Denúncias recebidas</strong>${reports.map((denuncia, index) => `<p style="font-size:12px;margin-top:6px"><b>${index + 1}.</b> ${bridge.escapeHtml(denuncia.motivo || "Sem motivo informado")} <span style="color:#64748b">(usuário ${bridge.escapeHtml(denuncia.denuncianteId || "não identificado")})</span></p>`).join("")}</div>` : "<p style=\"font-size:12px;color:#64748b\">Sem denúncias registradas.</p>"}<div class="adminStoreActions"><button type="button" class="btnSmallGreen" data-admin-reel-action="liberar" data-admin-reel="${bridge.escapeHtml(reel.id)}">✅ Liberar vídeo</button><button type="button" class="btnSmallDanger" data-admin-reel-action="bloquear" data-admin-reel="${bridge.escapeHtml(reel.id)}">⛔ Bloquear vídeo</button><button type="button" class="btnSmallDanger" data-admin-reel-action="excluir" data-admin-reel="${bridge.escapeHtml(reel.id)}">🗑️ Excluir vídeo</button></div></article>`;
      }).join("");
      area.querySelectorAll("[data-admin-reel]").forEach(botao => botao.addEventListener("click", () => {
        const { adminReel: reelId, adminReelAction: acao } = botao.dataset;
        if (acao === "excluir") excluirReelAdmin(reelId);
        else moderarReelAdmin(reelId, acao);
      }));
    } catch (erro) {
      console.error("Erro ao carregar moderação de Reels:", erro);
      area.textContent = erro?.code === "permission-denied"
        ? "O Firebase bloqueou a leitura. Confira as regras das coleções reels e denunciasReels."
        : "Não foi possível carregar a fila de moderação. Tente novamente.";
    }
  }

  async function excluirReelAdmin(reelId) {
    const usuario = getCurrentUser();
    if (!usuario || usuario.uid !== adminUid) return toast("Acesso restrito ao administrador.");
    if (!confirm("Tem certeza que deseja excluir definitivamente este vídeo e suas denúncias? Esta ação não poderá ser desfeita.")) return;
    try {
      const resposta = await fetch("/api/excluir-reel", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await usuario.getIdToken()}` },
        body: JSON.stringify({ reelId })
      });
      const resultado = await resposta.json().catch(() => ({}));
      if (!resposta.ok || !resultado.sucesso) throw new Error(resultado.erro || "Não foi possível excluir o vídeo.");
      reelsCache = reelsCache.filter(reel => reel.id !== reelId);
      renderFeed();
      toast("Vídeo e denúncias excluídos com sucesso.");
      await carregarReelsAdmin();
    } catch (erro) {
      console.error("Erro ao excluir Reel:", erro);
      toast(erro.message || "Não foi possível excluir o Reel.");
    }
  }

  async function moderarReelAdmin(reelId, acao) {
    const usuario = getCurrentUser();
    if (!usuario || usuario.uid !== adminUid) return toast("Acesso restrito ao administrador.");
    const liberar = acao === "liberar";
    if (!confirm(liberar ? "Liberar este vídeo para aparecer publicamente?" : "Bloquear este vídeo e removê-lo do feed público?")) return;
    try {
      await updateDoc(doc(db, "reels", reelId), {
        ativo: liberar,
        statusModeracao: liberar ? "liberado" : "bloqueado",
        moderadoPor: usuario.uid,
        moderadoEm: serverTimestamp()
      });
      reelsCache = reelsCache.map(reel => reel.id === reelId ? { ...reel, ativo: liberar, statusModeracao: liberar ? "liberado" : "bloqueado" } : reel);
      renderFeed();
      toast(liberar ? "Vídeo liberado no feed." : "Vídeo bloqueado e removido do feed.");
      await carregarReelsAdmin();
    } catch (erro) {
      console.error("Erro ao moderar Reel:", erro);
      toast("Não foi possível atualizar o Reel. Confira as regras de gravação do Firestore.");
    }
  }

  async function loadFeed() {
    const feed = document.getElementById("reelsFeed");
    if (!feed) return;
    feed.innerHTML = '<div class="reelsEmpty">Carregando vídeos...</div>';
    try {
      const resultado = await getDocs(query(collection(db, "reels"), where("ativo", "==", true), where("statusModeracao", "==", "liberado"), orderBy("criadoEm", "desc"), limit(40)));
      reelsCache = resultado.docs.map(documento => ({ id: documento.id, ...documento.data() })).filter(reel => reel.ativo === true && reel.statusModeracao === "liberado").sort((a, b) => millisReel(b.criadoEm) - millisReel(a.criadoEm)); renderFeed(); } catch (erro) { console.error("Erro ao carregar Reels:", erro); feed.innerHTML = '<div class="reelsEmpty">Não foi possível carregar os vídeos. Confira as regras de leitura da coleção <strong>reels</strong> no Firestore e tente novamente.</div>'; } }
  async function abrirProdutoDoReel(produtoId, produtoColecao = "produtos") { if (!produtoId) return toast("Este Reel não tem um anúncio vinculado."); try { const colecao = produtoColecao === "produtosLoja" ? "produtosLoja" : "produtos"; let produto = colecao === "produtos" ? getProducts().find(item => item.id === produtoId) : null; if (!produto) { const resultado = await getDoc(doc(db, colecao, produtoId)); if (resultado.exists()) produto = { id: resultado.id, ...resultado.data() }; } if (!produto || produto.ativo === false || (colecao === "produtos" && !isPublicProduct(produto))) return toast("Este anúncio não está mais disponível."); openProduct({ ...produto, lojaId: produto.lojaId || (colecao === "produtosLoja" ? produto.vendedorId : null) }); } catch (erro) { console.error("Erro ao abrir anúncio do Reel:", erro); toast("Não foi possível abrir este anúncio agora."); } }
  async function verificarElegibilidadeReel(uid) { const [lojaSnap, estabelecimentosSnap] = await Promise.all([getDoc(doc(db, "lojas", uid)).catch(() => null), getDocs(query(collection(db, "estabelecimentosProfissionais"), where("proprietarioId", "==", uid))).catch(() => null)]); const lojaAtiva = lojaSnap?.exists() && lojaSnap.data().ativo === true && lojaSnap.data().statusAdmin !== "suspensa"; const estabelecimentoAtivo = !!estabelecimentosSnap?.docs.some(documento => { const dados = documento.data(); return dados.ativo === true && dados.statusAdmin !== "suspenso"; }); return { lojaAtiva, estabelecimentoAtivo, elegivel: lojaAtiva || estabelecimentoAtivo }; }
  async function preencherProdutosReel() { const select = document.getElementById("reelProductSelect"); const usuario = getCurrentUser(); if (!select || !usuario) return; select.innerHTML = '<option value="">Verificando sua loja ou estabelecimento...</option>'; try { const elegibilidade = await verificarElegibilidadeReel(usuario.uid); if (!elegibilidade.elegivel) { reelsProductsCache = []; select.innerHTML = '<option value="">É necessário ter uma loja ou estabelecimento ativo</option>'; toast("A publicação de vídeos é exclusiva para contas com loja ou estabelecimento ativo."); return; } const consultas = [getDocs(query(collection(db, "produtos"), where("vendedorId", "==", usuario.uid)))]; if (elegibilidade.lojaAtiva) consultas.push(getDocs(query(collection(db, "produtosLoja"), where("lojaId", "==", usuario.uid)))); const resultados = await Promise.all(consultas); reelsProductsCache = []; resultados[0].docs.forEach(documento => { const produto = { id: documento.id, ...documento.data(), _reelColecao: "produtos" }; if (isPublicProduct(produto)) reelsProductsCache.push(produto); }); if (resultados[1]) resultados[1].docs.forEach(documento => { const produto = { id: documento.id, ...documento.data(), _reelColecao: "produtosLoja" }; if (produto.ativo === true) reelsProductsCache.push(produto); }); select.innerHTML = '<option value="">Selecione um anúncio ativo seu</option>' + reelsProductsCache.map(produto => `<option value="${bridge.escapeHtml(produto._reelColecao + ":" + produto.id)}">${bridge.escapeHtml(produto.nome)} — ${bridge.formatMoney(produto.preco)}</option>`).join(""); if (!reelsProductsCache.length) select.innerHTML = '<option value="">Publique um anúncio ativo antes de enviar um vídeo</option>'; } catch (erro) { console.error("Erro ao verificar elegibilidade para Reels:", erro); reelsProductsCache = []; select.innerHTML = '<option value="">Não foi possível verificar sua loja/estabelecimento</option>'; toast("Não foi possível verificar sua elegibilidade. Tente novamente."); } }
  async function abrirPublicacaoReel() { if (!getCurrentUser()) return showAuth("login"); await preencherProdutosReel(); if (!reelsProductsCache.length) return; openModal("publishReelModal"); }
  function validarVideoReel(arquivo) { return new Promise((resolve, reject) => { const url = URL.createObjectURL(arquivo); const video = document.createElement("video"); video.preload = "metadata"; video.onloadedmetadata = () => { const duracao = video.duration; URL.revokeObjectURL(url); if (!Number.isFinite(duracao) || duracao <= 0 || duracao > 60) reject(new Error("O vídeo precisa ter no máximo 60 segundos.")); else resolve(duracao); }; video.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Não foi possível ler o vídeo. Escolha um MP4, WebM ou MOV válido.")); }; video.src = url; }); }
  async function publicarReel(evento) { evento.preventDefault(); const usuario = getCurrentUser(); if (!usuario) return showAuth("login"); const elegibilidade = await verificarElegibilidadeReel(usuario.uid).catch(() => ({ elegivel: false })); if (!elegibilidade.elegivel) return toast("A publicação de vídeos é exclusiva para contas com loja ou estabelecimento ativo."); const modo = document.querySelector('input[name="reelSource"]:checked')?.value || "upload"; const arquivo = document.getElementById("reelVideoFile").files?.[0]; const youtubeId = modo === "youtube" ? obterYoutubeId(document.getElementById("reelYoutubeUrl").value) : ""; const [colecao, produtoId] = String(document.getElementById("reelProductSelect").value || "").split(":"); const produto = reelsProductsCache.find(item => item.id === produtoId && item._reelColecao === colecao); if (!produto) return toast("Selecione um anúncio ativo seu."); if (modo === "upload" && !arquivo) return toast("Escolha um vídeo para publicar."); if (modo === "youtube" && !youtubeId) return toast("Informe um link válido de vídeo do YouTube."); if (modo === "upload" && !["video/mp4", "video/webm", "video/quicktime"].includes(arquivo.type)) return toast("Use um vídeo nos formatos MP4, WebM ou MOV."); if (modo === "upload" && arquivo.size > 50 * 1024 * 1024) return toast("O vídeo deve ter no máximo 50 MB."); const botao = document.getElementById("publishReelSubmit"); botao.disabled = true; botao.textContent = modo === "upload" ? "Verificando vídeo..." : "Publicando link..."; try { if (modo === "upload") await validarVideoReel(arquivo); const reelRef = doc(collection(db, "reels")); let videoUrl; if (modo === "youtube") videoUrl = `https://www.youtube.com/watch?v=${youtubeId}`; else { if (!storage) storage = storageApi.getStorage(app); const extensao = arquivo.type.includes("webm") ? "webm" : arquivo.type.includes("quicktime") ? "mov" : "mp4"; const arquivoRef = storageApi.ref(storage, `reels/${usuario.uid}/${reelRef.id}.${extensao}`); botao.textContent = "Enviando vídeo..."; await storageApi.uploadBytes(arquivoRef, arquivo, { contentType: arquivo.type }); videoUrl = await storageApi.getDownloadURL(arquivoRef); } const resposta = await fetch("/api/publicar-reel", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await usuario.getIdToken()}` }, body: JSON.stringify({ reelId: reelRef.id, produtoId: produto.id, produtoColecao: produto._reelColecao, videoUrl, legenda: document.getElementById("reelCaption").value.trim().slice(0, 300) }) }); const resultado = await resposta.json().catch(() => ({})); if (!resposta.ok) throw new Error(resultado.erro || "Não foi possível publicar o vídeo."); document.getElementById("publishReelForm").reset(); alternarOrigemReel(); closeModal("publishReelModal"); toast("Vídeo publicado automaticamente!"); await loadFeed(); } catch (erro) { console.error("Erro ao publicar Reel:", erro); toast(erro?.message || "Não foi possível publicar o vídeo. Confira as regras do Firebase Storage e do Firestore."); } finally { botao.disabled = false; botao.textContent = "Publicar vídeo"; } }
  function alternarOrigemReel() { const modo = document.querySelector('input[name="reelSource"]:checked')?.value || "upload"; const upload = modo === "upload"; document.getElementById("reelUploadGroup").classList.toggle("hidden", !upload); document.getElementById("reelYoutubeGroup").classList.toggle("hidden", upload); document.getElementById("reelVideoFile").required = upload; document.getElementById("reelYoutubeUrl").required = !upload; }
  function bindUI() { document.querySelectorAll('input[name="reelSource"]').forEach(input => input.addEventListener("change", alternarOrigemReel)); alternarOrigemReel(); document.getElementById("publishReelForm")?.addEventListener("submit", publicarReel); const publicar = document.getElementById("publishReelBtn"); if (publicar) publicar.onclick = abrirPublicacaoReel; const abrirFeed = document.getElementById("homeOpenReels"); if (abrirFeed) abrirFeed.onclick = () => bridge.navigate("reelsPage"); const atualizarAdmin = document.getElementById("refreshAdminReelsBtn"); if (atualizarAdmin) atualizarAdmin.onclick = carregarReelsAdmin; }
  return Object.freeze({ renderFeed, loadFeed, loadAdmin: carregarReelsAdmin, bindUI });
}