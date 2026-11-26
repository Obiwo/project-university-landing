// Anuncios de pisos publicados en el panel. Lee la colección `pisos`.
document.addEventListener("DOMContentLoaded", () => {
    const TYPE_ORDER = ["Habitación", "Piso", "Residencia"];

    const listEl = document.getElementById("piso-list");
    const countEl = document.getElementById("piso-count");
    const zonesEl = document.getElementById("zones");
    const typeSwitch = document.getElementById("type-switch");
    const searchInput = document.getElementById("piso-search");
    const minInput = document.getElementById("price-min");
    const maxInput = document.getElementById("price-max");

    let listings = [];
    let type = "";
    let sort = "precio";
    const zones = new Set();

    document.querySelectorAll(".sort-switch button").forEach((button) => {
        button.addEventListener("click", () => {
            sort = button.dataset.sort;
            document.querySelectorAll(".sort-switch button").forEach((item) => {
                item.setAttribute("aria-pressed", item === button ? "true" : "false");
            });
            render();
        });
    });

    typeSwitch.addEventListener("click", (event) => {
        const button = event.target.closest("button[data-type]");
        if (!button) return;
        type = button.dataset.type;
        typeSwitch.querySelectorAll("button").forEach((item) => {
            item.setAttribute("aria-pressed", item === button ? "true" : "false");
        });
        render();
    });

    searchInput.addEventListener("input", render);
    minInput.addEventListener("input", render);
    maxInput.addEventListener("input", render);

    load();

    async function load() {
        countEl.textContent = "Cargando anuncios…";
        listEl.replaceChildren();
        if (!window.firebase) {
            showLoadError();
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
            const snapshot = await firebase.firestore().collection("pisos").get();
            listings = snapshot.docs
                .map(mapPiso)
                .filter((item) => item.published && item.title)
                .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, "es"));
            renderTypes();
            renderZones();
            render();
        } catch (err) {
            console.error("Error al cargar los pisos:", err);
            showLoadError();
        }
    }

    function mapPiso(doc) {
        const data = doc.data() || {};
        return {
            id: doc.id,
            title: data.title || "",
            photo: data.photo || "",
            type: data.type || "Piso",
            price: typeof data.price === "number" ? data.price : 0,
            city: data.city || "",
            zone: data.zone || "",
            rooms: typeof data.rooms === "number" ? data.rooms : 0,
            bathrooms: typeof data.bathrooms === "number" ? data.bathrooms : 0,
            size: typeof data.size === "number" ? data.size : 0,
            furnished: data.furnished === true,
            expensesIncluded: data.expensesIncluded === true,
            available: data.available || "",
            phone: String(data.phone || "").replace(/\D/g, ""),
            featured: data.featured === true,
            order: typeof data.order === "number" ? data.order : 0,
            published: data.published !== false,
        };
    }

    function renderTypes() {
        const present = new Set(listings.map((item) => item.type));
        const types = TYPE_ORDER.filter((item) => present.has(item));
        present.forEach((item) => {
            if (!types.includes(item)) types.push(item);
        });
        const current = typeSwitch.querySelector("button[aria-pressed='true']");
        typeSwitch.replaceChildren();
        const all = document.createElement("button");
        all.type = "button";
        all.dataset.type = "";
        all.textContent = "Todos";
        all.setAttribute("aria-pressed", !type ? "true" : "false");
        typeSwitch.append(all);
        types.forEach((name) => {
            const button = document.createElement("button");
            button.type = "button";
            button.dataset.type = name;
            button.textContent = name;
            button.setAttribute("aria-pressed", type === name ? "true" : "false");
            typeSwitch.append(button);
        });
        if (current && !typeSwitch.querySelector("[aria-pressed='true']")) {
            all.setAttribute("aria-pressed", "true");
            type = "";
        }
    }

    function renderZones() {
        const names = [...new Set(listings.map((item) => item.zone).filter(Boolean))]
            .sort((a, b) => a.localeCompare(b, "es"));
        zonesEl.replaceChildren();
        names.forEach((zone) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "zone-chip";
            button.textContent = zone;
            button.setAttribute("aria-pressed", zones.has(zone) ? "true" : "false");
            button.addEventListener("click", () => {
                if (zones.has(zone)) zones.delete(zone);
                else zones.add(zone);
                button.setAttribute("aria-pressed", zones.has(zone) ? "true" : "false");
                render();
            });
            zonesEl.append(button);
        });
    }

    function render() {
        const min = numberOrNull(minInput.value);
        const max = numberOrNull(maxInput.value);
        const term = normalize(searchInput.value.trim());
        let items = listings.slice();
        if (type) items = items.filter((item) => item.type === type);
        if (zones.size) items = items.filter((item) => zones.has(item.zone));
        if (term) {
            items = items.filter((item) => normalize([item.title, item.type, item.city, item.zone, item.available].join(" ")).includes(term));
        }
        if (min !== null) items = items.filter((item) => item.price >= min);
        if (max !== null) items = items.filter((item) => item.price <= max);

        items.sort((a, b) => {
            if (sort === "habitaciones") return b.rooms - a.rooms || a.price - b.price;
            return a.price - b.price || b.rooms - a.rooms;
        });

        const featured = items.find((item) => item.featured) || items[0] || null;
        const rest = featured ? items.filter((item) => item !== featured) : [];
        countEl.textContent = items.length
            ? `${items.length} anuncio${items.length === 1 ? "" : "s"}`
            : "Ningún anuncio con esos filtros";
        listEl.replaceChildren();

        if (!featured) {
            const empty = document.createElement("p");
            empty.className = "piso-empty";
            empty.textContent = listings.length
                ? "Prueba con otra zona o abre un poco el precio."
                : "Todavía no hay anuncios publicados.";
            listEl.append(empty);
            return;
        }

        listEl.append(featureCard(featured));
        if (!rest.length) return;
        const grid = document.createElement("div");
        grid.className = "piso-grid";
        rest.forEach((item) => grid.append(offerCard(item)));
        listEl.append(grid);
    }

    function featureCard(item) {
        const article = document.createElement("article");
        article.className = "piso-feature";

        const copy = document.createElement("div");
        copy.className = "piso-feature-copy";

        const eyebrow = document.createElement("p");
        eyebrow.className = "eyebrow";
        eyebrow.textContent = placeLabel(item);

        const title = document.createElement("h2");
        title.textContent = item.title;

        const detail = document.createElement("p");
        detail.className = "piso-detail";
        detail.textContent = facts(item).join(" · ");

        const price = document.createElement("p");
        price.className = "piso-feature-price";
        const amount = document.createElement("strong");
        amount.textContent = `${item.price} €`;
        const month = document.createElement("span");
        month.textContent = "/mes";
        price.append(amount, month);

        copy.append(eyebrow, title, detail, price);
        const contact = waLink(item, "btn btn-on-black wa-btn");
        if (contact) copy.append(contact);

        const photoWrap = document.createElement("div");
        photoWrap.className = "piso-feature-photo";
        photoWrap.append(listingPhoto(item));
        article.append(photoWrap, copy);
        return article;
    }

    function offerCard(item) {
        const article = document.createElement("article");
        article.className = "piso-card";
        const body = document.createElement("div");
        body.className = "piso-card-body";

        const eyebrow = document.createElement("p");
        eyebrow.className = "eyebrow";
        eyebrow.textContent = placeLabel(item);

        const title = document.createElement("h3");
        title.textContent = item.title;

        const detail = document.createElement("p");
        detail.className = "piso-detail";
        detail.textContent = facts(item).slice(0, 3).join(" · ");

        const meta = document.createElement("p");
        meta.className = "piso-meta";
        meta.textContent = item.available;

        const price = document.createElement("p");
        price.className = "piso-price";
        price.append(document.createTextNode(`${item.price} €`));
        const month = document.createElement("span");
        month.textContent = "/mes";
        price.append(month);

        body.append(eyebrow, title, detail, meta, price);
        const contact = waLink(item, "btn btn-solid wa-btn");
        if (contact) body.append(contact);
        article.append(listingPhoto(item, "piso-card-photo"), body);
        return article;
    }

    function facts(item) {
        const lines = [];
        if (item.available) lines.push(item.available);
        if (item.rooms) lines.push(`${item.rooms} hab`);
        if (item.bathrooms) lines.push(item.bathrooms === 1 ? "1 baño" : `${item.bathrooms} baños`);
        if (item.size) lines.push(`${item.size} m²`);
        if (item.furnished) lines.push("Amueblado");
        if (item.expensesIncluded) lines.push("Gastos incluidos");
        return lines;
    }

    function placeLabel(item) {
        const place = [item.zone, item.city].filter(Boolean).join(", ");
        return [item.type, place].filter(Boolean).join(" · ").toUpperCase();
    }

    function listingPhoto(item, className = "piso-photo") {
        const img = document.createElement("img");
        img.className = className;
        img.alt = item.title;
        img.src = photoSrc(item.photo);
        return img;
    }

    function photoSrc(photo) {
        if (!photo) return "assets/pisos/piso-estudio.jpg";
        if (/^https:\/\//i.test(photo)) return photo;
        return photo.replace(/^\//, "");
    }

    function waLink(item, className) {
        if (item.phone.length < 9) return null;
        const link = document.createElement("a");
        link.className = className;
        const text = `Hola, me interesa «${item.title}» en ${item.zone} (${item.price} €/mes).`;
        link.href = `https://wa.me/${item.phone}?text=${encodeURIComponent(text)}`;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.append(phoneIcon(), document.createTextNode("Contactar por WhatsApp"));
        return link;
    }

    function phoneIcon() {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("width", "22");
        svg.setAttribute("height", "22");
        svg.setAttribute("aria-hidden", "true");
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("fill", "currentColor");
        path.setAttribute("d", "M12.04 2C6.58 2 2.15 6.4 2.15 11.83c0 1.74.46 3.44 1.34 4.94L2 22l5.39-1.4a10 10 0 0 0 4.65 1.18h.01c5.46 0 9.89-4.4 9.89-9.83C21.94 6.4 17.5 2 12.04 2zm5.76 13.9c-.24.68-1.4 1.3-1.94 1.38-.5.08-1.12.11-1.8-.11-.42-.14-.95-.31-1.64-.6-2.88-1.24-4.76-4.14-4.9-4.33-.14-.19-1.16-1.54-1.16-2.94s.73-2.08 1-2.37c.24-.28.64-.41 1.02-.41.12 0 .23 0 .33.01.3.01.44.03.64.49.24.58.82 2 .89 2.15.07.14.12.32.02.5-.1.19-.14.31-.28.48-.14.16-.3.37-.42.49-.14.14-.28.29-.12.55.16.26.7 1.16 1.5 1.88 1.04.92 1.91 1.21 2.18 1.35.27.14.43.12.59-.07.16-.19.68-.79.86-1.06.18-.28.36-.23.6-.14.24.09 1.54.73 1.8.86.26.13.44.2.5.31.07.11.07.64-.17 1.32z");
        svg.append(path);
        return svg;
    }

    function showLoadError() {
        countEl.textContent = "";
        listEl.replaceChildren();
        const empty = document.createElement("p");
        empty.className = "piso-empty";
        empty.textContent = "No se pudieron cargar los anuncios.";
        listEl.append(empty);
    }

    function normalize(text) {
        return (text || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    }

    function numberOrNull(value) {
        if (value === "") return null;
        const number = Number(value);
        return Number.isFinite(number) ? number : null;
    }
});
