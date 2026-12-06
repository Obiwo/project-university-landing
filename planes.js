// Planes: los eventos, descuentos y collabs que publica Project University desde el panel.
// Lee tablon_ads (los planes; la colección conserva el nombre de cuando la sección
// era el Tablón), settings/planes (categorías y destacados) y planes_clicks.
// Cada clic en un botón se cuenta en la Cloud Function planes-click.
// Qué se ve, en qué orden y qué se destaca repite las reglas de
// src/lib/planesModel.js del panel.
document.addEventListener("DOMContentLoaded", () => {
    const CLICK_URL = "https://us-central1-project-university-fire.cloudfunctions.net/planes-click";

    const tabsEl = document.getElementById("planes-tabs");
    const typesEl = document.getElementById("planes-types");
    const status = document.getElementById("planes-status");
    const retry = document.getElementById("planes-retry");
    const grid = document.getElementById("planes-grid");
    const dialog = document.getElementById("planes-dialog");
    const dialogTitle = document.getElementById("planes-dialog-title");
    const dialogBody = document.getElementById("planes-dialog-body");
    const dialogClose = document.getElementById("planes-dialog-close");

    // Formato de cada categoría: decide qué enseña la tarjeta
    const KINDS = ["evento", "descuento", "collab"];
    const MODES = ["none", "manual", "top"];
    const NO_FEATURED = { mode: "none", adId: "" };
    // Categorías de partida, hasta que se guarden otras desde el panel
    const DEFAULT_CATEGORIES = [
        { id: "eventos", label: "Eventos", kind: "evento", enabled: true, featured: NO_FEATURED, subcategories: [] },
        {
            id: "descuentos",
            label: "Descuentos",
            kind: "descuento",
            enabled: true,
            featured: NO_FEATURED,
            subcategories: [
                { id: "cafeterias", label: "Cafeterías" },
                { id: "papelerias", label: "Papelerías" },
                { id: "comida", label: "Comida" },
                { id: "ocio", label: "Ocio" },
                { id: "academias", label: "Academias" },
            ],
        },
        { id: "collabs", label: "Collabs", kind: "collab", enabled: true, featured: NO_FEATURED, subcategories: [] },
    ];
    // Categorías y etiquetas de estado del tablón anterior
    const LEGACY_CATEGORIES = {
        evento: "eventos",
        promocion: "descuentos",
        colaboracion: "collabs",
        producto: "collabs",
        novedad: "collabs",
        otro: "collabs",
    };
    const LEGACY_BADGES = { proximamente: "Próximamente", ultimas: "Últimas entradas", agotado: "Agotado" };
    const ID_PATTERN = /^[a-z0-9-]{1,40}$/;
    // Un evento sin hora de fin se da por terminado 12 horas después de empezar
    const EVENT_GRACE = 12 * 60 * 60 * 1000;
    const DAY = 24 * 60 * 60 * 1000;
    const ZONE = "Europe/Madrid";
    const ARROW =
        '<svg class="plan-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"></path></svg>';

    // Planes que se ven ahora, ya ordenados, y categorías que tienen alguno
    let plans = [];
    let categories = [];
    let settings = { categories: [], featured: NO_FEATURED };
    let clicks = {};
    // Pestaña elegida (vacío es «Todos») y tipo de descuento dentro de ella
    let tab = "";
    let type = "";

    tabsEl.addEventListener("click", (event) => {
        const button = event.target.closest("button[data-tab]");
        if (!button) return;
        tab = button.dataset.tab;
        type = "";
        render();
    });
    typesEl.addEventListener("click", (event) => {
        const button = event.target.closest("button[data-type]");
        if (!button) return;
        type = button.dataset.type;
        render();
    });
    grid.addEventListener("click", (event) => {
        const cta = event.target.closest("[data-plan]");
        const plan = cta && plans.find((item) => item.id === cta.dataset.plan);
        if (!plan) return;
        track(plan.id);
        if (cta.tagName === "BUTTON") openTickets(plan);
    });
    // Abrir el enlace en otra pestaña con el botón central también cuenta
    grid.addEventListener("auxclick", (event) => {
        const link = event.button === 1 && event.target.closest("a[data-plan]");
        if (link) track(link.dataset.plan);
    });
    retry.addEventListener("click", load);
    dialogClose.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => {
        if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener("close", () => {
        // Vaciar el contenido corta la carga de la página integrada
        dialogBody.replaceChildren();
        document.documentElement.classList.remove("planes-locked");
    });

    load();

    async function load() {
        status.hidden = false;
        status.textContent = "Cargando planes…";
        retry.hidden = true;
        tabsEl.hidden = true;
        typesEl.hidden = true;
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
            const db = firebase.firestore();
            const [planSnap, settingsSnap, clickSnap] = await Promise.all([
                db.collection("tablon_ads").where("published", "==", true).get(),
                // Sin categorías guardadas o sin clics, la página sale igual con las de partida
                db.collection("settings").doc("planes").get().catch(() => null),
                db.collection("planes_clicks").get().catch(() => null),
            ]);
            const now = Date.now();
            const live = planSnap.docs
                .map(mapPlan)
                .filter((plan) => plan.title && isLive(plan, now))
                .sort(byOrder);
            settings = normalizeSettings(settingsSnap && settingsSnap.exists ? settingsSnap.data() : null, live);
            clicks = Object.fromEntries(
                (clickSnap ? clickSnap.docs : []).map((item) => {
                    const data = item.data() || {};
                    return [item.id, { total: typeof data.total === "number" ? data.total : 0, days: data.days || {} }];
                })
            );
            // Una categoría apagada o borrada se lleva sus planes; una vacía no sale en las pestañas
            const enabled = settings.categories.filter((category) => category.enabled);
            plans = live.filter((plan) => enabled.some((category) => category.id === plan.category));
            categories = enabled.filter((category) => plans.some((plan) => plan.category === category.id));
            status.hidden = true;
            render();
        } catch (err) {
            console.error("Error al cargar los planes:", err);
            fail();
        }
    }

    // ---------- Datos ----------

    function mapPlan(item) {
        const data = item.data() || {};
        const text = (value) => (typeof value === "string" ? value.trim() : "");
        const instant = (value) => (typeof value === "number" && value > 0 ? value : null);
        const link = (value) => (isHttps(value) ? value.trim() : "");
        const url = link(data.url);
        const ctaLabel = text(data.ctaLabel);
        const hasButton = Boolean(url && ctaLabel) && data.action !== "ninguna";
        // Los anuncios antiguos con código o instrucciones los enseñan como «Cómo usarlo»
        const legacyHowTo = [text(data.code) && `Código ${text(data.code)}`, text(data.instructions)].filter(Boolean).join(" · ");
        return {
            id: item.id,
            title: text(data.title),
            description: text(data.description),
            category: LEGACY_CATEGORIES[data.category] || text(data.category),
            subcategory: text(data.subcategory),
            imageUrl: link(data.imageUrl),
            eventStart: instant(data.eventStart),
            eventEnd: instant(data.eventEnd),
            publishAt: instant(data.publishAt),
            expiresAt: instant(data.expiresAt),
            createdAt: data.createdAt && typeof data.createdAt.toMillis === "function" ? data.createdAt.toMillis() : 0,
            place: text(data.place),
            discount: text(data.discount),
            howTo: text(data.howTo) || legacyHowTo,
            ctaLabel: hasButton ? ctaLabel : "",
            url: hasButton ? url : "",
            // Dentro de la web solo se abre lo que se marcó así; el resto, en otra pestaña
            embedded: hasButton && data.action === "integrado",
            badge: text(data.badge) || LEGACY_BADGES[data.state] || "",
            order: Number.isInteger(data.order) ? data.order : 0,
            legacyFeatured: data.featured === true,
            closed: data.state === "finalizado",
        };
    }

    // Un plan deja de verse al caducar o al terminar su evento, lo que llegue antes
    function isLive(plan, now) {
        if (plan.publishAt && plan.publishAt > now) return false;
        const eventEnd = plan.eventEnd || (plan.eventStart ? plan.eventStart + EVENT_GRACE : null);
        const ends = [plan.expiresAt, eventEnd].filter(Boolean);
        return !plan.closed && !(ends.length && Math.min(...ends) <= now);
    }

    // El orden elegido en el panel. A igualdad, lo más reciente arriba
    function byOrder(a, b) {
        const recency = (plan) => plan.publishAt || plan.createdAt || 0;
        return a.order - b.order || recency(b) - recency(a) || a.title.localeCompare(b.title, "es");
    }

    function normalizeSettings(raw, live) {
        if (!raw || !Array.isArray(raw.categories)) {
            // Sin nada guardado, se destaca el anuncio que tenía la casilla antigua
            const legacy = live.find((plan) => plan.legacyFeatured);
            return { categories: DEFAULT_CATEGORIES, featured: legacy ? { mode: "manual", adId: legacy.id } : NO_FEATURED };
        }
        const seen = new Set();
        const unique = (item) => item && !seen.has(item.id) && seen.add(item.id);
        return {
            categories: raw.categories.map(cleanCategory).filter(unique),
            featured: cleanSlot(raw.featured),
        };
    }

    function cleanCategory(item) {
        const label = item && typeof item.label === "string" ? item.label.trim() : "";
        if (!label || !ID_PATTERN.test(item.id || "") || !KINDS.includes(item.kind)) return null;
        const types = item.kind === "descuento" && Array.isArray(item.subcategories) ? item.subcategories : [];
        return {
            id: item.id,
            label,
            kind: item.kind,
            enabled: item.enabled !== false,
            featured: cleanSlot(item.featured),
            subcategories: types
                .filter((entry) => entry && ID_PATTERN.test(entry.id || "") && typeof entry.label === "string" && entry.label.trim())
                .map((entry) => ({ id: entry.id, label: entry.label.trim() })),
        };
    }

    function cleanSlot(slot) {
        const mode = slot && MODES.includes(slot.mode) ? slot.mode : "none";
        const adId = mode === "manual" && typeof slot.adId === "string" ? slot.adId : "";
        return mode === "manual" && !adId ? NO_FEATURED : { mode, adId };
    }

    function categoryOf(plan) {
        return categories.find((category) => category.id === plan.category);
    }

    // ---------- Destacado ----------

    function dayKey(millis) {
        return new Intl.DateTimeFormat("sv-SE", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(millis));
    }

    function weeklyClicks(id, now) {
        const days = clicks[id] && clicks[id].days;
        if (!days) return 0;
        let sum = 0;
        for (let i = 0; i < 7; i += 1) sum += Number(days[dayKey(now - i * DAY)]) || 0;
        return sum;
    }

    // El más clicado de los últimos 7 días; si esta semana no hay clics, el más clicado desde siempre
    function topPlan(list) {
        const now = Date.now();
        const best = (count) =>
            list.reduce((top, plan) => {
                const value = count(plan);
                return value > 0 && (!top || value > top.clicks) ? { plan, clicks: value } : top;
            }, null);
        const top = best((plan) => weeklyClicks(plan.id, now)) || best((plan) => (clicks[plan.id] ? clicks[plan.id].total : 0));
        return top ? top.plan : null;
    }

    // Cada pestaña tiene su destacado: uno elegido en el panel, el más clicado o ninguno
    function featuredOf(list) {
        const category = categories.find((item) => item.id === tab);
        const slot = category ? category.featured : settings.featured;
        if (slot.mode === "manual") return list.find((plan) => plan.id === slot.adId) || null;
        return slot.mode === "top" ? topPlan(list) : null;
    }

    // ---------- Pantalla ----------

    function render() {
        grid.setAttribute("aria-busy", "false");
        if (!categories.some((category) => category.id === tab)) tab = "";
        const inTab = plans.filter((plan) => !tab || plan.category === tab);
        const types = typesOf(inTab);
        if (!types.some((entry) => entry.id === type)) type = "";
        renderFilters(tabsEl, "tab", categories.length > 1 ? [{ id: "", label: "Todos" }, ...categories] : [], tab);
        renderFilters(typesEl, "type", types.length ? [{ id: "", label: "Todos" }, ...types] : [], type);
        if (!plans.length) {
            grid.innerHTML = `<p class="planes-empty">Pronto habrá planes aquí.</p>`;
            return;
        }
        // Al filtrar por tipo de descuento sale la lista tal cual, sin destacado
        const star = type ? null : featuredOf(inTab);
        const rest = inTab.filter((plan) => plan !== star && (!type || plan.subcategory === type));
        grid.innerHTML = (star ? card(star, true) : "") + rest.map((plan) => card(plan, false)).join("");
    }

    // Tipos de descuento con algún plan, cuando la pestaña es de descuentos y hay más de uno
    function typesOf(inTab) {
        const category = categories.find((item) => item.id === tab);
        if (!category) return [];
        const used = category.subcategories.filter((entry) => inTab.some((plan) => plan.subcategory === entry.id));
        return used.length > 1 ? used : [];
    }

    function renderFilters(container, name, options, current) {
        container.hidden = !options.length;
        container.innerHTML = options
            .map(
                (option) =>
                    `<button type="button" data-${name}="${esc(option.id)}" aria-pressed="${option.id === current ? "true" : "false"}">${esc(option.label)}</button>`
            )
            .join("");
    }

    function card(plan, featured) {
        const category = categoryOf(plan);
        const typeLabel = (category.subcategories.find((entry) => entry.id === plan.subcategory) || {}).label;
        const day = plan.eventStart ? dayParts(plan.eventStart) : null;
        const when = formatWhen(plan);
        const isDiscount = category.kind === "descuento";
        // Evento: «vie 12 dic · 23:00 · Sala». Descuento: el sitio y hasta cuándo, al final
        const facts = [when, plan.place].filter(Boolean).join(" · ");
        const flags = [
            featured ? `<span class="plan-flag plan-flag-star">Destacado</span>` : "",
            plan.badge ? `<span class="plan-flag">${esc(plan.badge)}</span>` : "",
        ].join("");
        const media = plan.imageUrl
            ? `<img class="plan-photo" src="${esc(plan.imageUrl)}" alt="" ${featured ? "" : 'loading="lazy" '}decoding="async">`
            : `<img class="plan-logo" src="assets/logo-white.png" alt="">`;

        return `<article class="plan${featured ? " is-featured" : ""}${plan.imageUrl ? "" : " is-plain"}">
            <div class="plan-media">
                ${media}
                ${flags ? `<div class="plan-flags">${flags}</div>` : ""}
                ${day ? `<p class="plan-day" aria-hidden="true"><strong>${esc(day.day)}</strong>${esc(day.month)}</p>` : ""}
            </div>
            <div class="plan-body">
                <p class="plan-category">${esc(typeLabel || category.label)}</p>
                <h2>${esc(plan.title)}</h2>
                ${facts && !isDiscount ? `<p class="plan-when">${esc(facts)}</p>` : ""}
                ${plan.description ? `<p class="plan-text">${esc(plan.description)}</p>` : ""}
                ${isDiscount && plan.discount ? `<p class="plan-discount">${esc(plan.discount)}</p>` : ""}
                ${isDiscount && plan.howTo ? `<p class="plan-how"><strong>Cómo usarlo:</strong> ${esc(plan.howTo)}</p>` : ""}
                ${facts && isDiscount ? `<p class="plan-note">${esc(facts)}</p>` : ""}
                ${cta(plan)}
            </div>
        </article>`;
    }

    function cta(plan) {
        if (!plan.url) return "";
        const button = plan.embedded
            ? `<button class="plan-cta" type="button" data-plan="${esc(plan.id)}">${esc(plan.ctaLabel)}</button>`
            : `<a class="plan-cta" href="${esc(plan.url)}" target="_blank" rel="noopener noreferrer" data-plan="${esc(plan.id)}">${esc(plan.ctaLabel)}${ARROW}</a>`;
        return `<div class="plan-foot">${button}</div>`;
    }

    // ---------- Entradas dentro de la web ----------

    // La venta de la plataforma, tal cual, en una ventana sobre la página. El enlace
    // de arriba queda siempre a mano por si la plataforma impide integrarse.
    function openTickets(plan) {
        if (typeof dialog.showModal !== "function") {
            window.open(plan.url, "_blank", "noopener,noreferrer");
            return;
        }
        dialogTitle.textContent = plan.title;
        dialogBody.innerHTML = `<p class="planes-embed-note">
                <span>Venta oficial de ${esc(hostOf(plan.url))}</span>
                <a href="${esc(plan.url)}" target="_blank" rel="noopener noreferrer">Abrir en pestaña nueva${ARROW}</a>
            </p>
            <div class="planes-embed">
                <p class="planes-embed-loading">Cargando…</p>
                <iframe src="${esc(embedUrl(plan.url))}" title="${esc(plan.title)}" allow="payment *; clipboard-write" referrerpolicy="strict-origin-when-cross-origin"></iframe>
            </div>`;
        const frame = dialogBody.querySelector("iframe");
        frame.addEventListener("load", () => frame.classList.add("is-loaded"), { once: true });
        document.documentElement.classList.add("planes-locked");
        if (!dialog.open) dialog.showModal();
    }

    // FourVenues no deja cargar sus páginas normales dentro de otra web, pero sí la
    // versión /iframe/ de la misma dirección, que es la que monta su widget:
    //   https://www.fourvenues.com/es/organizador/events/evento-ABCD
    //   → https://www.fourvenues.com/es/iframe/organizador/events/evento-ABCD
    function embedUrl(url) {
        let parsed;
        try {
            parsed = new URL(url);
        } catch (err) {
            return url;
        }
        if (!/(^|\.)fourvenues\.com$/i.test(parsed.hostname)) return url;
        const segments = parsed.pathname.split("/").filter(Boolean);
        const language = /^[a-z]{2}(-[a-z]{2})?$/i.test(segments[0] || "") ? segments.shift() : "";
        if (!segments.length || segments[0] === "iframe") return url;
        parsed.hostname = "www.fourvenues.com";
        parsed.pathname = `/${[language, "iframe", ...segments].filter(Boolean).join("/")}`;
        return parsed.toString();
    }

    function track(planId) {
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(planId || "")) return;
        try {
            fetch(CLICK_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ adId: planId }),
                keepalive: true,
                mode: "cors",
            }).catch(() => {});
        } catch (err) {
            /* El botón funciona igual si el recuento falla. */
        }
    }

    // ---------- Textos ----------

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
    function formatWhen(plan) {
        const thisYear = dayParts(Date.now()).year;
        const date = (parts, withWeekday) =>
            `${withWeekday ? `${parts.weekday} ` : ""}${parts.day} ${parts.month}${parts.year !== thisYear ? ` ${parts.year}` : ""}`;
        const time = (parts) => (parts.time === "00:00" ? "" : parts.time);
        const start = plan.eventStart ? dayParts(plan.eventStart) : null;
        const end = plan.eventEnd ? dayParts(plan.eventEnd) : null;
        if (start && end) {
            if (plan.eventEnd - plan.eventStart < DAY) {
                const hours = [time(start), time(end)].filter(Boolean).join(" – ");
                return [date(start, true), hours].filter(Boolean).join(" · ");
            }
            return `${date(start, false)} – ${date(end, false)}`;
        }
        if (start) return [date(start, true), time(start)].filter(Boolean).join(" · ");
        const until = plan.eventEnd || plan.expiresAt;
        return until ? `Hasta el ${date(dayParts(until), false)}` : "";
    }

    function fail() {
        status.hidden = false;
        status.textContent = "No se pudieron cargar los planes.";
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
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }
});
