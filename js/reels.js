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
