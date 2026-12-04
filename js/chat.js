/* =========================================================
   Perto — renderização da lista de conversas.
   A abertura e o estado da conversa continuam sob controle do app.
========================================================= */

export function renderConversations({
  container,
  conversations,
  user,
  onSelect
}) {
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
