// Directorio público de grupos de WhatsApp.
// Lee whatsapp_categories, whatsapp_groups, settings/whatsapp_featured
// y whatsapp_clicks. Cada clic en un grupo se cuenta en whatsapp-group-click.
document.addEventListener("DOMContentLoaded", () => {
    const CLICK_URL = "https://us-central1-project-university-fire.cloudfunctions.net/whatsapp-group-click";
    const DAY = 24 * 60 * 60 * 1000;
    const DEFAULT_ICON = "Home";
    const DEFAULT_COLOR = "#d93a1c";

    const searchForm = document.getElementById("grupos-search");
    const queryInput = document.getElementById("grupos-q");
    const clearButton = document.getElementById("grupos-clear");
    const featuredWrap = document.getElementById("grupos-featured");
    const featuredList = document.getElementById("grupos-featured-list");
    const meta = document.getElementById("grupos-meta");
    const status = document.getElementById("grupos-status");
    const retry = document.getElementById("grupos-retry");
    const list = document.getElementById("grupos-list");
    const catCount = document.getElementById("grupos-cat-count");
    const catLabel = document.getElementById("grupos-cat-label");
    const groupCount = document.getElementById("grupos-group-count");
    const groupLabel = document.getElementById("grupos-group-label");
    const copyButton = document.getElementById("grupos-copy");
    const copyLabel = document.getElementById("grupos-copy-label");
    const shareButton = document.getElementById("grupos-share");
    const shareLabel = document.getElementById("grupos-share-label");
    const aviso = document.getElementById("grupos-aviso");
    const avisoTitle = document.getElementById("grupos-aviso-title");
    const avisoText = document.getElementById("grupos-aviso-text");
    const avisoNext = document.getElementById("grupos-aviso-next");
    const avisoIg = document.getElementById("grupos-aviso-ig");
    const avisoGo = document.getElementById("grupos-aviso-go");

    let categories = [];
    let groups = [];
    let slots = [{ mode: "none", groupId: "" }, { mode: "none", groupId: "" }];
    let clicks = {};
    let query = "";
    const expanded = new Set();
    let pendingEntry = null;

    const esc = (value) => String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

    const isInvite = (url) => /^https:\/\/(chat\.whatsapp\.com|wa\.me|whatsapp\.com)\/\S+$/i.test((url || "").trim());
    const isHttps = (url) => /^https:\/\/\S+$/i.test((url || "").trim());
    const isColor = (value) => /^#[0-9a-f]{6}$/i.test(value || "");

    const normalize = (text) => (text || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");

    const strokeIcon = (name, className) => {
        const icons = window.GRUPOS_ICONS || {};
        const inner = icons[name] || icons[DEFAULT_ICON] || "";
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
    };

    const waIcon = (className) => `<svg class="${className}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.5 0 .16 5.33.16 11.89c0 2.1.55 4.15 1.6 5.96L0 24l6.3-1.65a11.9 11.9 0 0 0 5.76 1.47h.01c6.56 0 11.9-5.34 11.9-11.9 0-3.18-1.24-6.16-3.45-8.44ZM12.07 21.8h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.64-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.89 9.9-9.89 2.64 0 5.13 1.03 7 2.9a9.82 9.82 0 0 1 2.89 7c0 5.45-4.44 9.87-9.9 9.87Zm5.42-7.4c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.25-.46-2.38-1.47-.88-.78-1.47-1.75-1.64-2.05-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.49 0 1.47 1.07 2.89 1.22 3.09.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.69.62.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.42-.07-.12-.27-.2-.57-.35Z"/></svg>`;

    const byOrderThenName = (a, b) => a.order - b.order || a.name.localeCompare(b.name, "es");

    const buildSections = (cats, grps) => {
        const byName = new Map();
        for (const category of [...cats].sort(byOrderThenName)) {
            byName.set(category.name, { ...category, groups: [] });
        }
        const orphans = new Map();
        for (const group of grps) {
            if (byName.has(group.category)) {
                byName.get(group.category).groups.push(group);
            } else {
                if (!orphans.has(group.category)) {
                    orphans.set(group.category, {
                        id: null,
                        name: group.category,
                        url: "",
                        order: Number.MAX_SAFE_INTEGER,
                        description: "",
                        icon: DEFAULT_ICON,
                        color: DEFAULT_COLOR,
                        noticeOn: false,
                        notice: "",
                        instagramOn: false,
                        instagramUrl: "",
                        groups: [],
                    });
                }
                orphans.get(group.category).groups.push(group);
            }
        }
        const sections = [...byName.values(), ...[...orphans.values()].sort((a, b) => a.name.localeCompare(b.name, "es"))];
        for (const section of sections) section.groups.sort(byOrderThenName);
        return sections;
    };

    const publicSections = (sections) => sections
        .map((section) => ({
            ...section,
            url: isInvite(section.url) ? section.url.trim() : "",
            groups: section.groups.filter((group) => isInvite(group.url)),
        }))
        .filter((section) => section.url || section.groups.length);

    const visibleSections = () => {
        const term = normalize(query.trim());
        const sections = publicSections(buildSections(categories, groups));
        if (!term) return sections;
        return sections
            .map((section) => {
                if (normalize(section.name).includes(term) || normalize(section.description).includes(term)) return section;
                const matching = section.groups.filter((group) => normalize(group.name).includes(term));
                return matching.length ? { ...section, groups: matching, url: "" } : null;
            })
            .filter(Boolean);
    };

    const dayKey = (millis) => new Intl.DateTimeFormat("sv-SE", {
        timeZone: "Europe/Madrid",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(new Date(millis));

    const weeklyClicks = (groupId, now = Date.now()) => {
        const entry = clicks[groupId];
        if (!entry || !entry.days) return 0;
        let sum = 0;
        for (let i = 0; i < 7; i += 1) sum += Number(entry.days[dayKey(now - i * DAY)]) || 0;
        return sum;
    };

    const topGroupOfWeek = (now = Date.now()) => {
        let best = null;
        groups.forEach((group) => {
            if (!isInvite(group.url)) return;
            const count = weeklyClicks(group.id, now);
            if (count > 0 && (!best || count > best.clicks)) best = { group, clicks: count };
        });
        return best;
    };

    const featuredCards = () => {
        const top = topGroupOfWeek();
        const seen = new Set();
        const cards = [];
        slots.forEach((slot) => {
            let group = null;
            let trending = false;
            if (slot.mode === "manual") {
                group = groups.find((item) => item.id === slot.groupId) || null;
            } else if (slot.mode === "top" && top) {
                group = top.group;
                trending = true;
            }
            if (!group || !isInvite(group.url) || seen.has(group.id)) return;
            seen.add(group.id);
            cards.push({ group, trending });
        });
        return cards;
    };

    const sectionKey = (section) => section.id || section.name;

    const gateOf = (section) => {
        if (!section || section.noticeOn !== true) return null;
        const text = (section.notice || "").trim();
        if (!text) return null;
        const instagram = section.instagramOn === true && isHttps(section.instagramUrl)
            ? section.instagramUrl.trim()
            : "";
        return { title: section.name || "Importante", text, instagram };
    };

    const gateAttr = (section) => {
        const gate = gateOf(section);
        if (!gate) return "";
        const instagram = gate.instagram ? ` data-instagram="${esc(gate.instagram)}"` : "";
        return ` data-notice="${esc(gate.text)}" data-notice-title="${esc(gate.title)}"${instagram}`;
    };

    const brand = (icon, className) => `<span class="${className}">${strokeIcon(icon || DEFAULT_ICON, "")}</span>`;

    const avatar = (group) => {
        if (isHttps(group.photo)) {
            return `<img class="grupo-avatar" src="${esc(group.photo.trim())}" alt="">`;
        }
        return `<span class="grupo-avatar grupo-avatar-fallback">${waIcon("")}</span>`;
    };

    const row = (name, href, groupId, media, gate = "") => `<a class="grupo-row" href="${esc(href)}" target="_blank" rel="noopener noreferrer"${groupId ? ` data-group-id="${esc(groupId)}"` : ""}${gate}>
        <span class="grupo-row-id">${media}<span class="grupo-row-name">${esc(name)}</span></span>
        ${strokeIcon("ExternalLink", "grupo-ext")}
    </a>`;

    const renderFeatured = (cards) => {
        const filtering = query.trim() !== "";
        if (filtering || !cards.length) {
            featuredWrap.hidden = true;
            featuredList.innerHTML = "";
            return;
        }
        featuredWrap.hidden = false;
        featuredList.innerHTML = cards.map(({ group, trending }) => {
            const category = categories.find((item) => item.name === group.category);
            const icon = category?.icon || DEFAULT_ICON;
            const media = isHttps(group.photo)
                ? `<img class="featured-photo" src="${esc(group.photo.trim())}" alt="">`
                : brand(icon, "featured-mark");
            const kicker = trending ? "En tendencia" : "Destacado";
            const kickerIcon = trending ? "TrendingUp" : "Flame";
            const gate = category ? gateAttr(category) : "";
            return `<a class="featured-card" href="${esc(group.url.trim())}" target="_blank" rel="noopener noreferrer" data-group-id="${esc(group.id)}"${gate}>
                ${media}
                <span class="featured-copy">
                    <span class="featured-kicker">${strokeIcon(kickerIcon, "")}${esc(kicker)}</span>
                    <span class="featured-name">${esc(group.name)}</span>
                    <span class="featured-cat">${esc(group.category)}</span>
                </span>
                <span class="featured-go">${waIcon("")}</span>
            </a>`;
        }).join("");
    };

    const renderList = (sections) => {
        if (!sections.length) {
            const message = query.trim()
                ? "No hay grupos que coincidan con tu búsqueda."
                : "Todavía no hay grupos publicados.";
            list.innerHTML = `<p class="grupos-empty">${message}</p>`;
            return;
        }

        list.innerHTML = sections.map((section) => {
            const key = sectionKey(section);
            const icon = section.icon || DEFAULT_ICON;
            const gate = gateAttr(section);
            const title = `<span class="grupo-card-copy"><h3>${esc(section.name)}</h3>${section.description ? `<p>${esc(section.description)}</p>` : ""}</span>`;

            if (!section.groups.length) {
                return `<a class="grupo-compact grupo-tilt" href="${esc(section.url)}" target="_blank" rel="noopener noreferrer"${gate}>
                    <span class="grupo-card-id">${brand(icon, "grupo-brand")}${title}</span>
                    <span class="grupo-wa">${strokeIcon("ExternalLink", "")}</span>
                </a>`;
            }

            const open = expanded.has(key) || query.trim() !== "";
            const rows = [
                ...(section.url ? [{
                    html: row(`Entrar a ${section.name}`, section.url, "", `<span class="grupo-mini">${strokeIcon(icon, "")}</span>`, gate),
                }] : []),
                ...section.groups.map((group) => ({
                    html: row(group.name, group.url.trim(), group.id, avatar(group), gate),
                })),
            ];

            return `<article class="grupo-card grupo-tilt${open ? " is-open" : ""}">
                <div class="grupo-card-head">
                    <div class="grupo-card-id">${brand(icon, "grupo-brand")}${title}</div>
                    <button class="grupo-count" type="button" data-toggle="${esc(key)}" data-name="${esc(section.name)}" aria-expanded="${open ? "true" : "false"}" aria-controls="rows-${esc(key)}" aria-label="${open ? "Ocultar" : "Mostrar"} los grupos de ${esc(section.name)}">
                        ${rows.length}
                        ${strokeIcon("ChevronDown", "grupo-chevron")}
                    </button>
                </div>
                <div class="grupo-rows-wrap" id="rows-${esc(key)}"${open ? "" : " inert"}>
                    <div>
                        <div class="grupo-rows">${rows.map((item) => item.html).join("")}</div>
                    </div>
                </div>
            </article>`;
        }).join("");
    };

    const renderMeta = (sections) => {
        if (status.hidden === false && status.textContent) {
            meta.textContent = "";
            return;
        }
        const term = query.trim();
        if (!term) {
            meta.textContent = "";
            return;
        }
        const total = sections.reduce((acc, section) => acc + section.groups.length + (section.url ? 1 : 0), 0);
        meta.textContent = total ? `${total} resultado${total === 1 ? "" : "s"}` : "";
    };

    const renderCounts = () => {
        const sections = publicSections(buildSections(categories, groups));
        const totalGroups = sections.reduce((acc, section) => acc + section.groups.length + (section.url ? 1 : 0), 0);
        catCount.textContent = String(sections.length);
        groupCount.textContent = String(totalGroups);
        catLabel.textContent = sections.length === 1 ? "categoría" : "categorías";
        groupLabel.textContent = totalGroups === 1 ? "grupo" : "grupos";
    };

    const render = () => {
        const sections = visibleSections();
        renderCounts();
        renderFeatured(featuredCards());
        renderMeta(sections);
        renderList(sections);
        list.setAttribute("aria-busy", "false");
    };

    const track = (groupId) => {
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(groupId || "")) return;
        try {
            fetch(CLICK_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ groupId }),
                keepalive: true,
                mode: "cors",
            }).catch(() => {});
        } catch (err) {
            /* El enlace se abre igual si el recuento falla. */
        }
    };

    const openEntry = (href, groupId) => {
        const opened = window.open(href, "_blank", "noopener,noreferrer");
        if (!opened) window.location.assign(href);
        track(groupId);
    };

    const openGate = (gate, href, groupId) => {
        pendingEntry = { href, groupId, instagram: gate.instagram };
        avisoTitle.textContent = gate.title || "Importante";
        avisoText.textContent = gate.text;
        avisoNext.hidden = true;
        avisoIg.hidden = !gate.instagram;
        avisoGo.hidden = Boolean(gate.instagram);
        if (typeof aviso.showModal === "function") aviso.showModal();
        else openEntry(href, groupId);
    };

    const onOpen = (event) => {
        const link = event.target.closest("a[href]");
        if (!link || (!list.contains(link) && !featuredList.contains(link))) return;
        const text = link.getAttribute("data-notice");
        if (text) {
            event.preventDefault();
            openGate({
                title: link.getAttribute("data-notice-title") || "Importante",
                text,
                instagram: link.getAttribute("data-instagram") || "",
            }, link.href, link.getAttribute("data-group-id") || "");
            return;
        }
        const groupId = link.getAttribute("data-group-id");
        if (groupId) track(groupId);
    };

    list.addEventListener("click", (event) => {
        const toggle = event.target.closest("[data-toggle]");
        if (!toggle) return;
        const key = toggle.getAttribute("data-toggle");
        const card = toggle.closest(".grupo-card");
        const wrap = card?.querySelector(".grupo-rows-wrap");
        if (expanded.has(key)) expanded.delete(key);
        else expanded.add(key);
        const open = expanded.has(key) || query.trim() !== "";
        card?.classList.toggle("is-open", open);
        if (wrap) {
            if (open) wrap.removeAttribute("inert");
            else wrap.setAttribute("inert", "");
        }
        const name = toggle.getAttribute("data-name") || "";
        toggle.setAttribute("aria-expanded", open ? "true" : "false");
        toggle.setAttribute("aria-label", `${open ? "Ocultar" : "Mostrar"} los grupos de ${name}`);
    });

    const MAX_TILT = 7;
    let tilted = null;
    const canTilt = () => !window.matchMedia("(hover: none), (pointer: coarse)").matches
        && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const resetTilt = (card) => {
        if (!card) return;
        card.classList.remove("is-tilting");
        card.style.transition = "transform 400ms cubic-bezier(.2,.8,.2,1), box-shadow 300ms ease";
        card.style.transform = "";
    };

    const applyTilt = (card, event) => {
        const rect = card.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const px = (event.clientX - rect.left) / rect.width - 0.5;
        const py = (event.clientY - rect.top) / rect.height - 0.5;
        card.classList.add("is-tilting");
        card.style.transition = "transform 80ms ease-out, box-shadow 200ms ease";
        card.style.transform = `perspective(1000px) rotateX(${(-py * MAX_TILT * 2).toFixed(2)}deg) rotateY(${(px * MAX_TILT * 2).toFixed(2)}deg) translateY(-4px) scale(1.01)`;
    };

    list.addEventListener("mousemove", (event) => {
        if (!canTilt()) return;
        const card = event.target.closest(".grupo-tilt");
        if (tilted && tilted !== card) resetTilt(tilted);
        tilted = card;
        if (card) applyTilt(card, event);
    });
    list.addEventListener("mouseleave", () => {
        resetTilt(tilted);
        tilted = null;
    });
    document.addEventListener("click", onOpen);
    document.addEventListener("auxclick", (event) => {
        if (event.button !== 1) return;
        onOpen(event);
    });

    avisoIg.addEventListener("click", () => {
        if (!pendingEntry?.instagram) return;
        window.open(pendingEntry.instagram, "_blank", "noopener,noreferrer");
        avisoGo.hidden = false;
        avisoNext.hidden = false;
        avisoGo.focus();
    });
    avisoGo.addEventListener("click", () => {
        if (!pendingEntry) return;
        const entry = pendingEntry;
        pendingEntry = null;
        aviso.close();
        openEntry(entry.href, entry.groupId);
    });
    aviso.addEventListener("close", () => {
        pendingEntry = null;
    });

    const pageUrl = () => location.href.split("#")[0];
    let labelTimer = 0;
    const flashLabel = (node, next, previous) => {
        node.textContent = next;
        window.clearTimeout(labelTimer);
        labelTimer = window.setTimeout(() => {
            node.textContent = previous;
        }, 1800);
    };
    const copyLink = async () => {
        const url = pageUrl();
        try {
            await navigator.clipboard.writeText(url);
            return true;
        } catch (err) {
            try {
                const input = document.createElement("textarea");
                input.value = url;
                input.setAttribute("readonly", "");
                input.style.position = "fixed";
                input.style.left = "-9999px";
                document.body.appendChild(input);
                input.select();
                const ok = document.execCommand("copy");
                input.remove();
                return ok;
            } catch (fallbackErr) {
                return false;
            }
        }
    };
    copyButton.addEventListener("click", async () => {
        const ok = await copyLink();
        flashLabel(copyLabel, ok ? "Copiado" : "No se pudo", "Copiar");
    });
    shareButton.addEventListener("click", async () => {
        const url = pageUrl();
        if (navigator.share) {
            try {
                await navigator.share({
                    title: "Grupos de WhatsApp · Project University",
                    text: "Carreras, compra venta, pisos y muchos más. Encuentra el tuyo y entra con un click.",
                    url,
                });
                return;
            } catch (err) {
                if (err && err.name === "AbortError") return;
            }
        }
        const ok = await copyLink();
        flashLabel(shareLabel, ok ? "Copiado" : "No se pudo", "Compartir");
    });

    searchForm.addEventListener("submit", (event) => event.preventDefault());
    queryInput.addEventListener("input", () => {
        query = queryInput.value;
        clearButton.hidden = !query;
        render();
    });
    clearButton.addEventListener("click", () => {
        query = "";
        queryInput.value = "";
        clearButton.hidden = true;
        queryInput.focus();
        render();
    });
    retry.addEventListener("click", () => load());

    const showError = () => {
        list.innerHTML = "";
        featuredWrap.hidden = true;
        meta.textContent = "";
        catCount.textContent = "–";
        groupCount.textContent = "–";
        catLabel.textContent = "categorías";
        groupLabel.textContent = "grupos";
        status.hidden = false;
        status.textContent = "No se pudieron cargar los grupos.";
        retry.hidden = false;
        list.setAttribute("aria-busy", "false");
    };

    const mapGroup = (doc) => {
        const data = doc.data() || {};
        return {
            id: doc.id,
            name: data.name || "",
            category: data.category || "Otros",
            url: data.url || "",
            order: typeof data.order === "number" ? data.order : 0,
            photo: data.photo || "",
        };
    };

    const mapCategory = (doc) => {
        const data = doc.data() || {};
        return {
            id: doc.id,
            name: data.name || "",
            url: data.url || "",
            order: typeof data.order === "number" ? data.order : 0,
            description: data.description || "",
            icon: data.icon || DEFAULT_ICON,
            color: isColor(data.color) ? data.color : DEFAULT_COLOR,
            noticeOn: data.noticeOn === true,
            notice: typeof data.notice === "string" ? data.notice : "",
            instagramOn: data.instagramOn === true,
            instagramUrl: typeof data.instagramUrl === "string" ? data.instagramUrl : "",
        };
    };

    const cleanSlot = (slot) => {
        const mode = slot && (slot.mode === "manual" || slot.mode === "top" || slot.mode === "none") ? slot.mode : "none";
        return { mode, groupId: mode === "manual" && typeof slot.groupId === "string" ? slot.groupId : "" };
    };

    async function load() {
        status.hidden = false;
        status.textContent = "Cargando grupos…";
        retry.hidden = true;
        meta.textContent = "";
        list.innerHTML = '<div class="grupo-skel"></div><div class="grupo-skel"></div><div class="grupo-skel"></div><div class="grupo-skel"></div><div class="grupo-skel"></div><div class="grupo-skel"></div>';
        list.setAttribute("aria-busy", "true");

        if (!window.firebase) {
            showError();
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
            const [categorySnap, groupSnap, featuredSnap, clickSnap] = await Promise.all([
                db.collection("whatsapp_categories").get(),
                db.collection("whatsapp_groups").get(),
                db.collection("settings").doc("whatsapp_featured").get(),
                db.collection("whatsapp_clicks").get(),
            ]);

            categories = categorySnap.docs.map(mapCategory).filter((item) => item.name);
            groups = groupSnap.docs.map(mapGroup).filter((item) => item.name);
            const stored = featuredSnap.exists ? featuredSnap.data()?.slots : null;
            slots = [{ mode: "none", groupId: "" }, { mode: "none", groupId: "" }];
            if (Array.isArray(stored)) stored.slice(0, 2).forEach((slot, index) => { slots[index] = cleanSlot(slot); });
            clicks = Object.fromEntries(clickSnap.docs.map((doc) => {
                const data = doc.data() || {};
                return [doc.id, { total: typeof data.total === "number" ? data.total : 0, days: data.days || {} }];
            }));

            status.hidden = true;
            status.textContent = "";
            render();
        } catch (err) {
            console.error("Error al cargar los grupos:", err);
            showError();
        }
    }

    load();
});
