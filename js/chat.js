/* =========================================================
   Perto — conversas, mensagens, ofertas e avisos de leitura.
   O app principal injeta sessão, Firebase e ações de interface
   para manter as regras atuais sem depender de variáveis globais.
========================================================= */

export function renderConversations({ container, conversations, user, onSelect }) {
  if (!container) return;
  container.replaceChildren();

  const lista = [...new Map(
    (Array.isArray(conversations) ? conversations : []).map(conversa => [conversa.id, conversa])
  ).values()].sort((a, b) =>
    (b.atualizadoEm?.toMillis?.() || 0) - (a.atualizadoEm?.toMillis?.() || 0)
  );

  if (!lista.length) {
    container.innerHTML = '<div class="emptyState"><div class="emptyIcon">💬</div><strong>Nenhuma conversa ainda.</strong><div style="margin-top:5px">Abra um anúncio e fale com o vendedor.</div></div>';
    return;
  }

  lista.forEach(conversa => {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "profileAction";
    botao.style.cssText = "width:100%;margin-bottom:10px;text-align:left";

    const outroParticipante = conversa.compradorId === user?.uid ? "Vendedor" : "Comprador";
    const nomeProduto = document.createElement("strong");
    nomeProduto.textContent = conversa.produtoNome || "Anúncio";
    const resumo = document.createElement("span");
    resumo.style.cssText = "font-size:12px;color:#6b7280";
    resumo.textContent = `${outroParticipante} · ${conversa.ultimaMensagem || "Nova conversa"}`;

    botao.append("💬 ", nomeProduto, document.createElement("br"), resumo);
    botao.addEventListener("click", () => onSelect?.(conversa));
    container.appendChild(botao);
  });
}

export function createChatModule(bridge) {
  const {
    db,
    firestore,
    getCurrentUser,
    getCurrentUserData,
    getProducts,
    escapeHtml,
    formatMoney,
    toast,
    showAuth,
    openModal,
    closeModal
  } = bridge;
  const {
    doc,
    setDoc,
    getDoc,
    addDoc,
    collection,
    query,
    orderBy,
    getDocs,
    where,
    serverTimestamp,
    updateDoc,
    onSnapshot,
    limit,
    deleteDoc
  } = firestore;

  let conversationId = null;
  let chatProduct = null;
  let offerProduct = null;
  let currentChatUnsub = null;
  let unreadConversationUnsubs = [];
  let unreadMessageUnsubs = {};
  let unreadAlertUnsubs = {};
  let unreadCounts = {};

  function stopCurrentChat() {
    if (!currentChatUnsub) return;
    try { currentChatUnsub(); } catch (erro) { console.warn("Erro ao encerrar listener do chat:", erro); }
    currentChatUnsub = null;
  }

  function stopUnreadWatch() {
    unreadConversationUnsubs.forEach(unsub => { try { unsub(); } catch (erro) {} });
    unreadConversationUnsubs = [];
    Object.values(unreadMessageUnsubs).forEach(unsub => { try { unsub(); } catch (erro) {} });
    Object.values(unreadAlertUnsubs).forEach(unsub => { try { unsub(); } catch (erro) {} });
    unreadMessageUnsubs = {};
    unreadAlertUnsubs = {};
    unreadCounts = {};
    const badge = document.getElementById("chatUnreadBadge");
    if (badge) {
      badge.textContent = "0";
      badge.classList.add("hidden");
    }
  }

  function watchUnreadMessages(uid, notifyRealtime) {
    stopUnreadWatch();
    const badge = document.getElementById("chatUnreadBadge");
    if (!badge || !uid) return;
    const buyerConversations = new Map();
    const sellerConversations = new Map();

    function updateBadge() {
      const total = Object.values(unreadCounts).reduce((sum, count) => sum + count, 0);
      badge.textContent = total > 99 ? "99+" : String(total);
      badge.classList.toggle("hidden", total === 0);
    }

    function syncConversations() {
      const conversations = new Map([...buyerConversations, ...sellerConversations]);
      const currentIds = new Set(conversations.keys());

      Object.keys(unreadMessageUnsubs).forEach(id => {
        if (currentIds.has(id)) return;
        try { unreadMessageUnsubs[id](); } catch (erro) {}
        try { unreadAlertUnsubs[id]?.(); } catch (erro) {}
        delete unreadMessageUnsubs[id];
        delete unreadAlertUnsubs[id];
        delete unreadCounts[id];
      });

      conversations.forEach((conversation, id) => {
        if (unreadMessageUnsubs[id]) return;
        const unreadQuery = query(
          collection(db, "conversas", id, "mensagens"),
          where("lida", "==", false)
        );
        unreadMessageUnsubs[id] = onSnapshot(unreadQuery, snapshot => {
          unreadCounts[id] = snapshot.docs.filter(documento => documento.data().remetenteId !== uid).length;
          updateBadge();
        }, erro => console.error("Erro na contagem de mensagens:", erro.code, erro.message));

        let firstAlertRead = true;
        const latestMessagesQuery = query(
          collection(db, "conversas", id, "mensagens"),
          orderBy("criadoEm", "desc"),
          limit(5)
        );
        unreadAlertUnsubs[id] = onSnapshot(latestMessagesQuery, snapshot => {
          const added = firstAlertRead ? [] : snapshot.docChanges().filter(change => change.type === "added");
          firstAlertRead = false;
          const incoming = added.map(change => change.doc).filter(documento => documento.data().remetenteId !== uid);
          if (!incoming.length || typeof notifyRealtime !== "function") return;
          const latest = incoming[incoming.length - 1];
          const message = latest.data();
          const senderName = String(message.remetenteNome || "Alguém").trim();
          notifyRealtime({
            tipo: "mensagem",
            titulo: incoming.length > 1 ? `💬 ${senderName} enviou ${incoming.length} mensagens` : `💬 Mensagem de ${senderName}`,
            mensagem: String(message.texto || "Você recebeu uma mensagem.").slice(0, 140),
            duracaoSomMs: 2000,
            id: latest.id
          });
        }, erro => console.warn("Erro ao observar novas mensagens:", id, erro));
      });
      updateBadge();
    }

    function updateConversationMap(map, snapshot) {
      map.clear();
      snapshot.docs.forEach(documento => map.set(documento.id, { id: documento.id, ...documento.data() }));
      syncConversations();
    }

    function watchConversationQuery(map, conversationQuery, label) {
      const unsubscribe = onSnapshot(conversationQuery, snapshot => updateConversationMap(map, snapshot), erro => {
        console.error(`Erro ao consultar conversas (${label}):`, erro.code, erro.message);
      });
      unreadConversationUnsubs.push(unsubscribe);
    }

    badge.textContent = "0";
    badge.classList.add("hidden");
    watchConversationQuery(
      buyerConversations,
      query(collection(db, "conversas"), where("compradorId", "==", uid)),
      "compradorId"
    );
    watchConversationQuery(
      sellerConversations,
      query(collection(db, "conversas"), where("vendedorId", "==", uid)),
      "vendedorId"
    );
  }

  async function startChat(product, offer = false) {
    const user = getCurrentUser();
    if (!user) return showAuth("login");
    if (product.vendedorId === user.uid) return toast("Você não pode conversar com você mesmo.");

    chatProduct = product;
    conversationId = `${product.id}_${user.uid}_${product.vendedorId}`;
    const reference = doc(db, "conversas", conversationId);
    try {
      const snapshot = await getDoc(reference);
      if (!snapshot.exists()) {
        await setDoc(reference, {
          produtoId: product.id,
          produtoNome: product.nome,
          produtoPreco: Number(product.preco || 0),
          vendedorId: product.vendedorId,
          compradorId: user.uid,
          participantes: [user.uid, product.vendedorId],
          ultimaMensagem: "",
          atualizadoEm: serverTimestamp()
        });
      }
      closeModal("productModal");
      openChatModal();
      if (offer) openOffer(product);
    } catch (erro) {
      console.error("Erro ao abrir conversa:", erro);
      toast("Não foi possível abrir a conversa. Confira as regras do Firestore.");
    }
  }

  function openChatModal() {
    if (!conversationId) return;
    const user = getCurrentUser();
    document.getElementById("chatTitle").textContent = chatProduct?.nome || "Conversa";
    document.getElementById("chatProductInfo").textContent = chatProduct ? formatMoney(chatProduct.preco) : "";
    document.getElementById("chatModal").classList.add("open");
    document.getElementById("offerBtn").style.display = chatProduct?.vendedorId === user?.uid ? "none" : "block";
    listenMessages();
    loadConversationOffers();
  }

  function listenMessages() {
    stopCurrentChat();
    if (!conversationId) return;
    const activeConversationId = conversationId;
    const messagesQuery = query(
      collection(db, "conversas", activeConversationId, "mensagens"),
      orderBy("criadoEm", "desc"),
      limit(100)
    );

    currentChatUnsub = onSnapshot(messagesQuery, snapshot => {
      if (conversationId !== activeConversationId) return;
      const container = document.getElementById("messagesList");
      if (!container) return;
      container.replaceChildren();
      [...snapshot.docs].reverse().forEach(documento => {
        const message = documento.data();
        const user = getCurrentUser();
        const userData = getCurrentUserData();
        const mine = message.remetenteId === user?.uid;
        const senderName = String(
          message.remetenteNome ||
          (mine ? userData?.nome : (message.remetenteId === chatProduct?.vendedorId ? chatProduct?.vendedorNome : "Comprador")) ||
          (mine ? user?.displayName || user?.email : "Usuário") ||
          (mine ? "Você" : "Remetente")
        ).trim();
        const row = document.createElement("div");
        row.style.cssText = `display:flex;justify-content:${mine ? "flex-end" : "flex-start"};margin:6px 0`;
        row.innerHTML = `<div style="max-width:82%;padding:9px 12px;border-radius:14px;background:${mine ? "#111827" : "#fff"};color:${mine ? "#fff" : "#111827"};font-size:13px"><div style="font-size:10px;font-weight:700;opacity:.75;margin-bottom:4px">${escapeHtml(senderName)}</div><div>${escapeHtml(message.texto)}</div></div>`;
        container.appendChild(row);
        if (!mine && message.lida !== true) {
          updateDoc(doc(db, "conversas", activeConversationId, "mensagens", documento.id), { lida: true })
            .catch(erro => console.error("Erro ao marcar mensagem como lida:", erro));
        }
      });
      if (snapshot.size === 100) {
        const aviso = document.createElement("div");
        aviso.textContent = "Exibindo as 100 mensagens mais recentes desta conversa.";
        aviso.style.cssText = "text-align:center;color:#6b7280;font-size:11px;padding:8px";
        container.prepend(aviso);
      }
      container.scrollTop = container.scrollHeight;
    }, erro => console.error("Erro ao acompanhar mensagens:", erro));
  }

  async function sendMessage() {
    const input = document.getElementById("chatMessageInput");
    const text = input?.value.trim() || "";
    const user = getCurrentUser();
    if (!text || !conversationId) return;
    if (!user) return toast("Entre na sua conta para enviar mensagens.");
    if (text.length > 2000) return toast("A mensagem deve ter no máximo 2.000 caracteres.");
    try {
      const userData = getCurrentUserData();
      await addDoc(collection(db, "conversas", conversationId, "mensagens"), {
        remetenteId: user.uid,
        remetenteNome: String(userData?.nome || userData?.nomeCompleto || user.displayName || user.email || "Usuário").trim(),
        texto: text,
        criadoEm: serverTimestamp(),
        lida: false
      });
      await updateDoc(doc(db, "conversas", conversationId), {
        ultimaMensagem: text,
        atualizadoEm: serverTimestamp()
      });
      input.value = "";
    } catch (erro) {
      console.error("Erro ao enviar mensagem:", erro);
      toast("Não foi possível enviar a mensagem.");
    }
  }

  async function loadConversations() {
    const container = document.getElementById("chatList");
    const user = getCurrentUser();
    if (!container) return;
    if (!user) {
      container.replaceChildren();
      return;
    }
    container.innerHTML = '<div class="emptyState"><div class="emptyIcon">💬</div><strong>Carregando conversas...</strong></div>';
    try {
      const [buyerSnapshot, sellerSnapshot] = await Promise.all([
        getDocs(query(collection(db, "conversas"), where("compradorId", "==", user.uid), limit(50))),
        getDocs(query(collection(db, "conversas"), where("vendedorId", "==", user.uid), limit(50)))
      ]);
      const unique = new Map();
      [...buyerSnapshot.docs, ...sellerSnapshot.docs].forEach(documento => {
        unique.set(documento.id, { id: documento.id, ...documento.data() });
      });
      renderConversations({
        container,
        conversations: [...unique.values()],
        user,
        onSelect: conversation => {
          const product = getProducts().find(item => item.id === conversation.produtoId);
          chatProduct = product || {
            id: conversation.produtoId,
            nome: conversation.produtoNome,
            preco: conversation.produtoPreco,
            vendedorId: conversation.vendedorId
          };
          conversationId = conversation.id;
          openChatModal();
        }
      });
    } catch (erro) {
      console.error("Erro ao carregar conversas:", erro.code, erro.message);
      container.innerHTML = '<div class="emptyState"><div class="emptyIcon">⚠️</div><strong>Não foi possível carregar as conversas.</strong><div style="margin-top:5px">Tente novamente em instantes.</div></div>';
    }
  }

  async function clearConversations() {
    const user = getCurrentUser();
    if (!user) return showAuth("login");
    if (!confirm("Apagar permanentemente todas as suas conversas e mensagens? Isso também removerá o histórico para a outra pessoa e não pode ser desfeito.")) return;
    const button = document.getElementById("clearConversationsBtn");
    if (!button) return;
    button.disabled = true;
    button.textContent = "Limpando conversas...";
    try {
      const [buyer, seller] = await Promise.all([
        getDocs(query(collection(db, "conversas"), where("compradorId", "==", user.uid))),
        getDocs(query(collection(db, "conversas"), where("vendedorId", "==", user.uid)))
      ]);
      const conversations = new Map([...buyer.docs, ...seller.docs].map(snapshot => [snapshot.id, snapshot.ref]));
      let deletedCount = 0;
      for (const [id, reference] of conversations) {
        for (const subcollection of ["mensagens", "ofertas"]) {
          const snapshot = await getDocs(collection(db, "conversas", id, subcollection));
          for (let index = 0; index < snapshot.docs.length; index += 20) {
            await Promise.all(snapshot.docs.slice(index, index + 20).map(item => deleteDoc(item.ref)));
          }
        }
        await deleteDoc(reference);
        deletedCount++;
      }
      stopCurrentChat();
      conversationId = null;
      chatProduct = null;
      closeModal("chatModal");
      toast(deletedCount ? `${deletedCount} conversa(s) e seus históricos foram apagados.` : "Não havia conversas para limpar.");
      await loadConversations();
    } catch (erro) {
      console.error("Erro ao limpar conversas:", erro);
      toast("Não foi possível limpar todas as conversas. Confira as regras do Firestore para excluir conversas, mensagens e ofertas.");
      await loadConversations();
    } finally {
      button.disabled = false;
      button.textContent = "🧹 Limpar todas as conversas";
    }
  }

  function openOffer(product = chatProduct) {
    if (!product) return;
    if (product.vendedorId === getCurrentUser()?.uid) return toast("Você é o vendedor deste anúncio.");
    offerProduct = product;
    document.getElementById("offerContext").textContent = `${product.nome} · preço anunciado ${formatMoney(product.preco)}`;
    document.getElementById("offerValue").value = "";
    document.getElementById("offerValue").max = String(Math.max(1, Number(product.preco || 0) * 10));
    document.getElementById("offerModal").classList.add("open");
  }

  async function loadConversationOffers() {
    const container = document.getElementById("sellerOfferActions");
    const user = getCurrentUser();
    if (!container || !conversationId || !user) return;
    const activeConversationId = conversationId;
    container.classList.remove("hidden");
    container.innerHTML = '<div style="font-size:13px;color:#6b7280">Carregando ofertas...</div>';
    try {
      const snapshot = await getDocs(query(
        collection(db, "conversas", activeConversationId, "ofertas"),
        orderBy("criadoEm", "desc"),
        limit(20)
      ));
      if (conversationId !== activeConversationId) return;
      container.replaceChildren();
      if (snapshot.empty) {
        container.classList.add("hidden");
        return;
      }
      const heading = document.createElement("div");
      heading.textContent = "Ofertas deste anúncio";
      heading.style.cssText = "font-weight:800;font-size:14px;margin:10px 0";
      container.appendChild(heading);
      snapshot.forEach(documento => {
        const offer = documento.data();
        const row = document.createElement("div");
        row.style.cssText = "background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:10px;margin:7px 0;font-size:13px";
        const status = offer.status || "pendente";
        const statusText = status === "aceita" ? "Aceita" : status === "recusada" ? "Recusada" : "Pendente";
        const line = document.createElement("div");
        line.style.cssText = "display:flex;justify-content:space-between;gap:8px";
        const value = document.createElement("strong");
        value.textContent = formatMoney(offer.valor);
        const state = document.createElement("span");
        state.style.color = status === "aceita" ? "#15803d" : status === "recusada" ? "#b91c1c" : "#92400e";
        state.textContent = statusText;
        line.append(value, state);
        const owner = document.createElement("div");
        owner.style.cssText = "font-size:11px;color:#6b7280;margin-top:3px";
        owner.textContent = offer.compradorId === user.uid ? "Sua oferta" : "Oferta do comprador";
        row.append(line, owner);
        if (status === "pendente" && offer.vendedorId === user.uid) {
          const actions = document.createElement("div");
          actions.style.cssText = "display:flex;gap:8px;margin-top:9px";
          const accept = document.createElement("button");
          accept.className = "btn btnPrimary";
          accept.textContent = "Aceitar";
          accept.style.flex = "1";
          accept.onclick = () => respondToOffer(documento.id, "aceita", offer);
          const decline = document.createElement("button");
          decline.className = "btn";
          decline.textContent = "Recusar";
          decline.style.cssText = "flex:1;background:#f3f4f6;color:#111827";
          decline.onclick = () => respondToOffer(documento.id, "recusada", offer);
          actions.append(accept, decline);
          row.appendChild(actions);
        }
        container.appendChild(row);
      });
    } catch (erro) {
      console.error("Erro ao carregar ofertas:", erro);
      container.innerHTML = '<div style="font-size:12px;color:#b91c1c">Não foi possível carregar as ofertas. Confira as regras do Firestore.</div>';
    }
  }

  async function respondToOffer(offerId, status, offer) {
    const user = getCurrentUser();
    if (!conversationId || offer.vendedorId !== user?.uid) return toast("Ação não permitida.");
    try {
      await updateDoc(doc(db, "conversas", conversationId, "ofertas", offerId), {
        status,
        respondidaEm: serverTimestamp(),
        respondidaPor: user.uid
      });
      const message = status === "aceita"
        ? `✅ O vendedor aceitou a oferta de ${formatMoney(offer.valor)}.`
        : `A oferta de ${formatMoney(offer.valor)} foi recusada pelo vendedor.`;
      const userData = getCurrentUserData();
      await addDoc(collection(db, "conversas", conversationId, "mensagens"), {
        remetenteId: user.uid,
        remetenteNome: String(userData?.nome || userData?.nomeCompleto || user.displayName || user.email || "Usuário").trim(),
        texto: message,
        criadoEm: serverTimestamp(),
        lida: false
      });
      await updateDoc(doc(db, "conversas", conversationId), {
        ultimaMensagem: message,
        atualizadoEm: serverTimestamp()
      });
      toast(status === "aceita" ? "Oferta aceita." : "Oferta recusada.");
      await loadConversationOffers();
    } catch (erro) {
      console.error("Erro ao responder à oferta:", erro);
      toast("Não foi possível responder à oferta. Confira as regras do Firestore.");
    }
  }

  async function submitOffer() {
    const user = getCurrentUser();
    const value = Number(document.getElementById("offerValue").value);
    if (!Number.isFinite(value) || value <= 0) return toast("Digite um valor válido maior que zero.");
    if (offerProduct?.preco > 0 && value > Number(offerProduct.preco) * 10) return toast("A oferta não pode ultrapassar 10 vezes o preço anunciado.");
    if (!conversationId || !offerProduct || !user) return toast("Abra uma conversa antes de fazer uma oferta.");
    if (offerProduct.vendedorId === user.uid) return toast("Você não pode fazer oferta no seu próprio anúncio.");
    try {
      await addDoc(collection(db, "conversas", conversationId, "ofertas"), {
        produtoId: offerProduct.id,
        compradorId: user.uid,
        vendedorId: offerProduct.vendedorId,
        valor: Number(value.toFixed(2)),
        status: "pendente",
        criadoEm: serverTimestamp()
      });
      const message = `💰 Fiz uma oferta de ${formatMoney(value)} pelo anúncio.`;
      const userData = getCurrentUserData();
      await addDoc(collection(db, "conversas", conversationId, "mensagens"), {
        remetenteId: user.uid,
        remetenteNome: String(userData?.nome || userData?.nomeCompleto || user.displayName || user.email || "Usuário").trim(),
        texto: message,
        criadoEm: serverTimestamp(),
        lida: false
      });
      await updateDoc(doc(db, "conversas", conversationId), {
        ultimaMensagem: message,
        atualizadoEm: serverTimestamp()
      });
      closeModal("offerModal");
      toast("Oferta enviada!");
      await loadConversationOffers();
    } catch (erro) {
      console.error("Erro ao enviar oferta:", erro);
      toast("Não foi possível enviar a oferta. Confira as regras do Firestore.");
    }
  }

  function bindUI() {
    const sendButton = document.getElementById("sendMessageBtn");
    if (sendButton) sendButton.onclick = sendMessage;
    const input = document.getElementById("chatMessageInput");
    if (input) input.onkeydown = evento => { if (evento.key === "Enter") sendMessage(); };
    const clearButton = document.getElementById("clearConversationsBtn");
    if (clearButton) clearButton.onclick = clearConversations;
    const offerButton = document.getElementById("offerBtn");
    if (offerButton) offerButton.onclick = () => openOffer(chatProduct);
    const submitOfferButton = document.getElementById("submitOfferBtn");
    if (submitOfferButton) submitOfferButton.onclick = submitOffer;
  }

  return Object.freeze({
    startChat,
    loadConversations,
    watchUnreadMessages,
    stopCurrentChat,
    stopUnreadWatch,
    bindUI
  });
}
