// Tablón: escaparate de anuncios que publica Project University desde el panel.
// Las reglas de visibilidad y estado repiten las de src/lib/tablonModel.js del panel.
document.addEventListener("DOMContentLoaded", () => {
    const filtersEl = document.getElementById("tablon-filters");
    const status = document.getElementById("tablon-status");
    const retry = document.getElementById("tablon-retry");
    const grid = document.getElementById("tablon-grid");
    const dialog = document.getElementById("tablon-dialog");
    const dialogTitle = document.getElementById("tablon-dialog-title");
    const dialogBody = document.getElementById("tablon-dialog-body");
    const dialogClose = document.getElementById("tablon-dialog-close");

    const CATEGORIES = [
        { id: "evento", label: "Evento", plural: "Eventos" },
        { id: "colaboracion", label: "Colaboración", plural: "Colaboraciones" },
        { id: "promocion", label: "Promoción", plural: "Promociones" },
        { id: "producto", label: "Producto", plural: "Productos" },
        { id: "novedad", label: "Novedad", plural: "Novedades" },
        { id: "otro", label: "Anuncio", plural: "Otros" },
    ];
    const ACTIONS = ["enlace", "integrado", "codigo", "instrucciones"];
    const STATUS_LABELS = {
        proximamente: "Próximamente",
        ultimas: "Últimas entradas",
        agotado: "Agotado",
        finalizado: "Finalizado",
    };
    // Un evento sin fecha de fin se da por terminado 12 horas después de empezar
    const EVENT_GRACE = 12 * 60 * 60 * 1000;
    const DAY = 24 * 60 * 60 * 1000;
    const ZONE = "Europe/Madrid";
    const ARROW =
        '<svg class="ad-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"></path></svg>';

    let ads = [];
    let category = "";
    // Anuncios cuyo código ya se ha enseñado en esta visita
    const revealed = new Set();

    filtersEl.addEventListener("click", (event) => {
        const button = event.target.closest("button[data-category]");
        if (!button) return;
        category = button.dataset.category;
        renderFilters();
        render();
    });
    grid.addEventListener("click", (event) => {
        const button = event.target.closest("button[data-ad]");
        if (!button) return;
        const ad = ads.find((item) => item.id === button.dataset.ad);
        if (ad) openAd(ad);
    });
    retry.addEventListener("click", load);
    dialogClose.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => {
        if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener("close", () => {
        // El aviso de cierre llega con retraso: si ya hay otro anuncio abierto, se deja como está
        if (dialog.open) return;
        // Vaciar el contenido corta la carga de la página integrada
        dialogBody.replaceChildren();
        dialog.classList.remove("is-embed");
        document.documentElement.classList.remove("tablon-locked");
    });
    dialogBody.addEventListener("click", onDialogClick);

    load();

    async function load() {
        status.hidden = false;
        status.textContent = "Cargando anuncios…";
        retry.hidden = true;
        filtersEl.hidden = true;
        grid.replaceChildren();
        grid.setAttribute("aria-busy", "true");
        if (!window.firebase) {
            fail();
            return;
        }
        try {
            if (!firebase.apps.length) {
                firebase.initializeApp({
                    apiKey: "AIzaSyDdM2Y3FrkKxkXppk7SmUAWWmOV5aay8fo",
                    authDomain: "project-university-fire.firebaseapp.com",
                    projectId: "project-university-fire",
                    storageBucket: "project-university-fire.firebasestorage.app",
                    messagingSenderId: "1084197803636",
                    appId: "1:1084197803636:web:10dfc754c924af1a8be321",
                });
            }
            const snapshot = await firebase.firestore().collection("tablon_ads").where("published", "==", true).get();
            const now = Date.now();
            ads = snapshot.docs
                .map(mapAd)
                .filter((ad) => ad.title && isLive(ad, now))
                .map((ad) => ({ ...ad, status: adStatus(ad, now) }))
                .sort(byPriority);
            status.hidden = true;
            renderFilters();
            render();
        } catch (err) {
            console.error("Error al cargar el tablón:", err);
            fail();
        }
    }

    function mapAd(item) {
        const data = item.data() || {};
        const text = (value) => (typeof value === "string" ? value.trim() : "");
        const instant = (value) => (typeof value === "number" && value > 0 ? value : null);
        const link = (value) => (isHttps(value) ? value.trim() : "");
        const action = ACTIONS.includes(data.action) ? data.action : "ninguna";
        const ad = {
            id: item.id,
            title: text(data.title),
            description: text(data.description),
            category: CATEGORIES.some((entry) => entry.id === data.category) ? data.category : "otro",
            imageUrl: link(data.imageUrl),
            eventStart: instant(data.eventStart),
            eventEnd: instant(data.eventEnd),
            publishAt: instant(data.publishAt),
            expiresAt: instant(data.expiresAt),
            createdAt: data.createdAt && typeof data.createdAt.toMillis === "function" ? data.createdAt.toMillis() : 0,
            ctaLabel: text(data.ctaLabel),
            action,
            url: link(data.url),
            followUrl: link(data.followUrl),
            code: text(data.code),
            instructions: text(data.instructions),
            featured: data.featured === true,
            state: typeof data.state === "string" ? data.state : "auto",
            badge: text(data.badge),
        };
        // Un botón al que le falta su destino no se enseña
        const usable =
            ad.ctaLabel &&
            ((ad.action === "enlace" && ad.url) ||
                (ad.action === "integrado" && ad.url) ||
                (ad.action === "codigo" && ad.code) ||
                (ad.action === "instrucciones" && ad.instructions));
        if (!usable) ad.action = "ninguna";
        return ad;
    }

    function isLive(ad, now) {
        if (ad.publishAt && ad.publishAt > now) return false;
        if (ad.expiresAt && ad.expiresAt <= now) return false;
        return true;
    }

    function adStatus(ad, now) {
        if (STATUS_LABELS[ad.state]) return ad.state;
        const end = ad.eventEnd || (ad.eventStart ? ad.eventStart + EVENT_GRACE : null);
        return end && end <= now ? "finalizado" : "activo";
    }

    // Destacados arriba, terminados al final y, en cada grupo, lo más reciente primero
    function byPriority(a, b) {
        const rank = (ad) => (ad.status === "finalizado" ? 2 : ad.featured ? 0 : 1);
        const recency = (ad) => ad.publishAt || ad.createdAt || 0;
        return rank(a) - rank(b) || recency(b) - recency(a) || a.title.localeCompare(b.title, "es");
    }

    function renderFilters() {
        const used = CATEGORIES.filter((entry) => ads.some((ad) => ad.category === entry.id));
        if (used.length < 2) {
            category = "";
            filtersEl.hidden = true;
            filtersEl.replaceChildren();
            return;
        }
        if (category && !used.some((entry) => entry.id === category)) category = "";
        filtersEl.hidden = false;
        filtersEl.innerHTML = [{ id: "", plural: "Todo" }, ...used]
            .map(
                (entry) =>
                    `<button type="button" data-category="${esc(entry.id)}" aria-pressed="${entry.id === category ? "true" : "false"}">${esc(entry.plural)}</button>`
            )
            .join("");
    }

    function render() {
        grid.setAttribute("aria-busy", "false");
        if (!ads.length) {
            grid.innerHTML = `<p class="tablon-empty">Pronto habrá anuncios aquí.</p>`;
            return;
        }
        const visible = ads.filter((ad) => !category || ad.category === category);
        grid.innerHTML = visible.map(card).join("");
    }

    function card(ad) {
        const finished = ad.status === "finalizado";
        const featured = ad.featured && !finished;
        const label = categoryOf(ad).label;
        const when = formatWhen(ad);
        const day = ad.eventStart ? dayParts(ad.eventStart) : null;
        const flags = [
            STATUS_LABELS[ad.status] ? `<span class="ad-flag ad-flag-${esc(ad.status)}">${esc(STATUS_LABELS[ad.status])}</span>` : "",
            ad.badge && !finished ? `<span class="ad-flag ad-flag-badge">${esc(ad.badge)}</span>` : "",
        ].join("");
        const media = ad.imageUrl
            ? `<img src="${esc(ad.imageUrl)}" alt="" loading="lazy" decoding="async">`
            : `<span class="ad-media-word" aria-hidden="true">${esc(categoryOf(ad).plural)}</span>`;

        return `<article class="ad${featured ? " is-featured" : ""}${finished ? " is-finished" : ""}${ad.imageUrl ? "" : " is-plain"}">
            <div class="ad-media">
                ${media}
                ${flags ? `<div class="ad-flags">${flags}</div>` : ""}
                ${day ? `<p class="ad-day" aria-hidden="true"><strong>${esc(day.day)}</strong>${esc(day.month)}</p>` : ""}
            </div>
            <div class="ad-body">
                <p class="ad-category">${esc(label)}</p>
                <h2>${esc(ad.title)}</h2>
                ${when ? `<p class="ad-when">${esc(when)}</p>` : ""}
                ${ad.description ? `<p class="ad-text">${esc(ad.description)}</p>` : ""}
                ${cta(ad)}
            </div>
        </article>`;
    }

    function cta(ad) {
        if (ad.status === "finalizado" || ad.action === "ninguna") return "";
        let button = `<button class="ad-cta" type="button" data-ad="${esc(ad.id)}">${esc(ad.ctaLabel)}</button>`;
        if (ad.status === "agotado") {
            button = `<span class="ad-cta is-off">Agotado</span>`;
        } else if (ad.action === "enlace") {
            button = `<a class="ad-cta" href="${esc(ad.url)}" target="_blank" rel="noopener noreferrer">${esc(ad.ctaLabel)}${ARROW}</a>`;
        }
        return `<div class="ad-foot">${button}</div>`;
    }

    // ---------- Ventana del anuncio ----------

    function openAd(ad) {
        // La ventana integrada lleva el nombre del anuncio; las demás ya lo enseñan dentro
        dialogTitle.textContent = ad.action === "integrado" ? ad.title : ad.ctaLabel;
        if (ad.action === "integrado") {
            dialog.classList.add("is-embed");
            dialogBody.innerHTML = embedView(ad);
            const frame = dialogBody.querySelector("iframe");
            frame.addEventListener("load", () => frame.classList.add("is-loaded"), { once: true });
        } else {
            dialog.classList.remove("is-embed");
            dialogBody.innerHTML = offerView(ad);
            dialogBody.dataset.ad = ad.id;
        }
        document.documentElement.classList.add("tablon-locked");
        if (!dialog.open) dialog.showModal();
    }

    // La página oficial de la plataforma, tal cual, dentro de la web. El enlace
    // de arriba queda siempre a mano por si la plataforma impide integrarse.
    function embedView(ad) {
        return `<p class="tablon-embed-note">
                <span>Web oficial de ${esc(hostOf(ad.url))}</span>
                <a href="${esc(ad.url)}" target="_blank" rel="noopener noreferrer">Abrir en pestaña nueva${ARROW}</a>
            </p>
            <div class="tablon-embed">
                <p class="tablon-embed-loading">Cargando…</p>
                <iframe src="${esc(ad.url)}" title="${esc(ad.title)}" allow="payment *; clipboard-write" referrerpolicy="strict-origin-when-cross-origin"></iframe>
            </div>`;
    }

    function offerView(ad) {
        const locked = ad.action === "codigo" && ad.followUrl && !revealed.has(ad.id);
        const parts = [`<p class="ad-category">${esc(categoryOf(ad).label)}</p>`, `<h2>${esc(ad.title)}</h2>`];
        if (ad.instructions) parts.push(`<p class="tablon-offer-text">${esc(ad.instructions)}</p>`);
        if (ad.action === "codigo") {
            if (locked) {
                parts.push(
                    `<a class="tablon-offer-btn" data-reveal href="${esc(ad.followUrl)}" target="_blank" rel="noopener noreferrer">${esc(followLabel(ad.followUrl))}${ARROW}</a>`,
                    `<p class="tablon-offer-hint">El código aparece al pulsar.</p>`
                );
            } else {
                parts.push(
                    `<div class="tablon-code">
                        <span class="tablon-code-value">${esc(ad.code)}</span>
                        <button type="button" data-copy="${esc(ad.code)}">Copiar</button>
                    </div>`
                );
            }
        }
        if (ad.url && !locked) {
            parts.push(
                `<a class="tablon-offer-btn" href="${esc(ad.url)}" target="_blank" rel="noopener noreferrer">${ad.action === "codigo" ? "Usar el código" : "Continuar"}${ARROW}</a>`
            );
        }
        return `<div class="tablon-offer">${parts.join("")}</div>`;
    }

    function onDialogClick(event) {
        const reveal = event.target.closest("a[data-reveal]");
        if (reveal) {
            const ad = ads.find((item) => item.id === dialogBody.dataset.ad);
            if (!ad) return;
            revealed.add(ad.id);
            // El enlace se abre en otra pestaña; al volver, el código ya está a la vista
            setTimeout(() => {
                if (dialog.open && dialogBody.dataset.ad === ad.id) dialogBody.innerHTML = offerView(ad);
            }, 300);
            return;
        }
        const copy = event.target.closest("button[data-copy]");
        if (copy) copyCode(copy);
    }

    async function copyCode(button) {
        const code = button.dataset.copy;
        let done = false;
        try {
            await navigator.clipboard.writeText(code);
            done = true;
        } catch (err) {
            const value = button.parentElement.querySelector(".tablon-code-value");
            const range = document.createRange();
            range.selectNodeContents(value);
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
            try {
                done = document.execCommand("copy");
            } catch (copyErr) {
                done = false;
            }
        }
        // Si el navegador no deja copiar, el código queda seleccionado para copiarlo a mano
        button.textContent = done ? "Copiado" : "Seleccionado";
        if (done) setTimeout(() => (button.textContent = "Copiar"), 2000);
    }

    // ---------- Textos ----------

    function categoryOf(ad) {
        return CATEGORIES.find((entry) => entry.id === ad.category) || CATEGORIES[CATEGORIES.length - 1];
    }

    function followLabel(url) {
        const host = hostOf(url);
        if (host.includes("instagram")) return "Seguir en Instagram";
        if (host.includes("tiktok")) return "Seguir en TikTok";
        return "Ir al paso previo";
    }

    function hostOf(url) {
        try {
            return new URL(url).hostname.replace(/^www\./, "");
        } catch (err) {
            return "";
        }
    }

    function dayParts(millis) {
        const parts = new Intl.DateTimeFormat("es-ES", {
            timeZone: ZONE,
            weekday: "short",
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
        }).formatToParts(new Date(millis));
        const get = (type) => (parts.find((part) => part.type === type) || {}).value || "";
        const clean = (value) => value.replace(".", "");
        return {
            weekday: clean(get("weekday")),
            day: get("day"),
            month: clean(get("month")),
            year: get("year"),
            time: `${get("hour")}:${get("minute")}`,
        };
    }

    // "vie 12 dic · 23:00", "12 dic – 14 dic" o "Hasta el 31 dic"
    function formatWhen(ad) {
        const thisYear = dayParts(Date.now()).year;
        const date = (parts, withWeekday) =>
            `${withWeekday ? `${parts.weekday} ` : ""}${parts.day} ${parts.month}${parts.year !== thisYear ? ` ${parts.year}` : ""}`;
        const time = (parts) => (parts.time === "00:00" ? "" : parts.time);
        const start = ad.eventStart ? dayParts(ad.eventStart) : null;
        const end = ad.eventEnd ? dayParts(ad.eventEnd) : null;
        if (start && end) {
            if (ad.eventEnd - ad.eventStart < DAY) {
                const hours = [time(start), time(end)].filter(Boolean).join(" – ");
                return [date(start, true), hours].filter(Boolean).join(" · ");
            }
            return `${date(start, false)} – ${date(end, false)}`;
        }
        if (start) return [date(start, true), time(start)].filter(Boolean).join(" · ");
        if (end) return `Hasta el ${date(end, false)}`;
        return "";
    }

    function fail() {
        status.hidden = false;
        status.textContent = "No se pudieron cargar los anuncios.";
        retry.hidden = false;
        grid.setAttribute("aria-busy", "false");
    }

    function isHttps(value) {
        return typeof value === "string" && /^https:\/\/\S+$/i.test(value.trim());
    }

    function esc(value) {
        return String(value ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }
});
