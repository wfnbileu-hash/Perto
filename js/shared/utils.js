/* =========================================================
   Utilitários compartilhados pelo Perto.
   Funções puras para escapar conteúdo e formatar valores.
========================================================= */

export function escapeHtml(valor) {
  return String(valor ?? "").replace(/[&<>"']/g, caractere => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[caractere]);
}

export function formatMoney(valor) {
  const numero = Number(valor || 0);
  return (Number.isFinite(numero) ? numero : 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });
}
