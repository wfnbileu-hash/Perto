/* =========================================================
   PERTO LOJAS — carregamento da vitrine pública
   Usa a sessão e a conexão Firebase já inicializadas pelo app.
========================================================= */

export function initPertoLojas(bridge) {
  if (!bridge?.db || !bridge?.auth) {
    console.error("[Perto Lojas] Ponte Firebase indisponível.");
    return false;
  }

  const firestore = bridge.firestore || {};
  const { collection, doc, query, where, onSnapshot } = firestore;
  if (!collection || !doc || !query || !where || !onSnapshot) {
    console.error("[Perto Lojas] Recursos Firestore incompletos.");
    return false;
  }

  let lojas = [];
  let lojasAtivas = [];
  let minhaLoja = null;
  let lojasUnsub = null;
  let minhaLojaUnsub = null;
  let carregada = false;
  let erroListener = false;
  let primeiraLeituraResolve;
  let primeiraLeitura = new Promise(resolve => { primeiraLeituraResolve = resolve; });

  function normalizarCidade(valor) {
    return String(valor || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase()
      .replace(/\s*[-,/ ]\s*|\s+/g, " ")
      .replace(/\s+(ac|al|ap|am|ba|ce|df|es|go|ma|mt|ms|mg|pa|pb|pr|pe|pi|rj|rn|rs|ro|rr|sc|sp|se|to)\s*$/i, "")
      .trim();
  }

  function publicarLojas() {
    const resultados = document.getElementById("storesResults");
    if (!resultados) return;

    const cidade = normalizarCidade(document.getElementById("storeCity")?.value || "");
    const lista = lojasAtivas.slice();

    if (minhaLoja && !lista.some(loja => loja.id === minhaLoja.id)) {
      lista.push({ ...minhaLoja, aguardandoAtivacao: minhaLoja.ativo !== true });
    }

    lojas = lista
      .filter(loja => !cidade || normalizarCidade(loja.cidade) === cidade)
      .sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR"));

    carregada = true;
    erroListener = false;
    bridge.onStoresLoaded?.(lojas.slice());
  }

  function pararAtualizacoes() {
    if (lojasUnsub) {
      lojasUnsub();
      lojasUnsub = null;
    }
    if (minhaLojaUnsub) {
      minhaLojaUnsub();
      minhaLojaUnsub = null;
    }
    carregada = false;
    lojasAtivas = [];
    minhaLoja = null;
    lojas = [];
    primeiraLeitura = new Promise(resolve => { primeiraLeituraResolve = resolve; });
  }

  function iniciarAtualizacoes() {
    if (lojasUnsub) return primeiraLeitura;

    erroListener = false;
    const consultaLojas = query(
      collection(bridge.db, "lojas"),
      where("ativo", "==", true)
    );

    lojasUnsub = onSnapshot(consultaLojas, snapshot => {
      lojasAtivas = snapshot.docs.map(documento => ({
        id: documento.id,
        ...documento.data()
      }));
      publicarLojas();
      primeiraLeituraResolve?.();
      primeiraLeituraResolve = null;
    }, erro => {
      console.error("[Perto Lojas] Erro ao receber atualizações das lojas:", erro);
      erroListener = true;
      primeiraLeituraResolve?.();
      primeiraLeituraResolve = null;
      const resultados = document.getElementById("storesResults");
      if (!carregada && resultados) {
        resultados.innerHTML = '<div class="storeEmpty">Não foi possível carregar as lojas. Tente novamente.</div>';
      }
    });

    const usuario = bridge.getCurrentUser?.() || bridge.auth.currentUser;
    if (usuario) {
      minhaLojaUnsub = onSnapshot(doc(bridge.db, "lojas", usuario.uid), snapshot => {
        minhaLoja = snapshot.exists()
          ? { id: snapshot.id, ...snapshot.data() }
          : null;
        publicarLojas();
      }, erro => console.warn("[Perto Lojas] Não foi possível acompanhar sua loja:", erro));
    }

    return primeiraLeitura;
  }

  async function carregarVitrineLojas(forcarAtualizacao = false) {
    const resultados = document.getElementById("storesResults");
    if (!resultados) return;

    if (forcarAtualizacao && erroListener) pararAtualizacoes();
    if (carregada) {
      publicarLojas();
      return;
    }

    if (!lojasUnsub) {
      resultados.innerHTML = '<div class="storeEmpty">Carregando lojas...</div>';
    }
    await iniciarAtualizacoes();
  }

  window.__pertoLojas = Object.freeze({
    carregarVitrineLojas,
    pararAtualizacoes,
    getLojas: () => lojas.slice(),
    normalizarCidade
  });

  if (window.__pertoLojasSolicitado) {
    delete window.__pertoLojasSolicitado;
    carregarVitrineLojas();
  }

  console.info("[Perto Lojas] Módulo de vitrine inicializado.");
  return true;
}
