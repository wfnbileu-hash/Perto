/* =========================================================
   PERTO SERVIÇOS — organização da página e dos painéis
   Reaproveita os cartões e os fluxos já registrados pelo app.
========================================================= */

export function initPertoServicos(bridge = window.__pertoProfissionais) {
  const page = document.getElementById("servicesPage");
  const menu = document.getElementById("servicesMenu");

  if (!page || !menu) {
    console.warn("[Perto Serviços] Página ou menu ainda não disponível.");
    return false;
  }

  if (page.dataset.pertoServicosReady === "true") return true;
  page.dataset.pertoServicosReady = "true";

  if (!document.querySelector("[data-perto-servicos-css]")) {
    const stylesheet = document.createElement("link");
    stylesheet.rel = "stylesheet";
    stylesheet.href = "./css/servicos.css";
    stylesheet.dataset.pertoServicosCss = "true";
    document.head.appendChild(stylesheet);
  }

  const botoes = [...menu.querySelectorAll(":scope > button")];
  const grupos = [
    {
      id: "mobilidade",
      titulo: "Corridas e fretes",
      descricao: "Acesse os fluxos de mobilidade disponíveis no Perto.",
      localizar: texto => /Corridas urbanas|Fretes em geral/i.test(texto)
    },
    {
      id: "descobrir",
      titulo: "Encontre o que precisa",
      descricao: "Busque profissionais e veja pedidos publicados na sua região.",
      localizar: texto => /Encontrar profissionais|Encontrar pedidos/i.test(texto)
    },
    {
      id: "gerenciar",
      titulo: "Ofereça e acompanhe serviços",
      descricao: "Divulgue seu trabalho ou gerencie seus pedidos.",
      localizar: texto => /Sou profissional|Meus pedidos/i.test(texto)
    }
  ];

  const fragmento = document.createDocumentFragment();
  const usados = new Set();

  grupos.forEach(grupo => {
    const itens = botoes.filter(botao => grupo.localizar(botao.textContent || ""));
    if (!itens.length) return;

    const cabecalho = document.createElement("div");
    cabecalho.className = "servicesGroupHeading";
    cabecalho.dataset.group = grupo.id;
    cabecalho.setAttribute("role", "heading");
    cabecalho.setAttribute("aria-level", "2");

    const titulo = document.createElement("h2");
    titulo.textContent = grupo.titulo;
    const descricao = document.createElement("p");
    descricao.textContent = grupo.descricao;
    cabecalho.append(titulo, descricao);
    fragmento.appendChild(cabecalho);

    itens.forEach(botao => {
      botao.classList.add("servicesHubCard", `servicesHubCard-${grupo.id}`);
      usados.add(botao);
      fragmento.appendChild(botao);
    });
  });

  botoes.filter(botao => !usados.has(botao)).forEach(botao => {
    botao.classList.add("servicesHubCard");
    fragmento.appendChild(botao);
  });

  menu.replaceChildren(fragmento);
  menu.setAttribute("aria-label", "Opções de serviços do Perto");

  page.querySelectorAll(
    "#professionalSearchPanel, #serviceOpenRequestsPanel, #myServiceRequestsPanel, #pertoCorridasPanel, #pertoFretesPanel"
  ).forEach(painel => {
    painel.setAttribute("tabindex", "-1");
  });

  if (!bridge?.db || !bridge?.auth) {
    console.warn("[Perto Serviços] Inicializado sem ponte Firebase; recursos existentes continuam disponíveis.");
  }

  return true;
}
