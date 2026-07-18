/* ==========================================================================
   ElectroMart storefront logic
   All discount math runs client-side against rules fetched from /api/meta
   so totals update instantly on every quantity/cart change.
   ========================================================================== */
(function () {
  "use strict";

  const state = {
    products: [],
    meta: { quantity_rules: [], cart_rules: [], coupons: [], flash_sale_end: null },
    cart: JSON.parse(localStorage.getItem("em_cart") || "{}"), // { productId: qty }
    appliedCoupon: null,
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const rupee = (n) => "₹" + Math.round(n).toLocaleString("en-IN");

  // ------------------------------------------------------------------ fetch
  async function loadMeta() {
    const res = await fetch("/api/meta");
    state.meta = await res.json();
    renderCoupons();
    startFlashTimer();
  }

  async function loadProducts(params) {
    const qs = new URLSearchParams(params || {}).toString();
    const res = await fetch("/api/products" + (qs ? "?" + qs : ""));
    return res.json();
  }

  async function loadInitialSections() {
    const [flash, trending, all] = await Promise.all([
      loadProducts({ flash_sale: "1" }),
      loadProducts({ trending: "1" }),
      loadProducts({}),
    ]);
    state.products = all;
    renderRow("flashSaleRow", flash, true);
    renderRow("trendingRow", trending, false);
    renderGrid(all);
  }

  // -------------------------------------------------------------- rendering
  function starRow(rating) {
    return `<span class="em-star">${rating.toFixed(1)} ★</span>`;
  }

  function productCard(p) {
    const outOfStock = p.stock <= 0;
    const qty = state.cart[p.id] || 0;
    return `
    <div class="em-card" data-id="${p.id}">
      <div class="em-card-media">
        <img src="${p.image_url}" alt="${p.name}" loading="lazy">
        ${p.discount_percent > 0 ? `<span class="em-badge">${p.discount_percent}% OFF</span>` : ""}
        ${p.is_flash_sale ? `<span class="em-badge em-badge-trend"><i class="bi bi-lightning-charge-fill"></i></span>` : ""}
        ${outOfStock ? `<span class="em-badge-oos">Out of Stock</span>` : ""}
      </div>
      <div class="em-card-body">
        <div class="em-card-cat">${p.category} · ${p.brand}</div>
        <div class="em-card-name">${p.name}</div>
        <div class="em-card-rating">${starRow(p.rating)} <span>${p.warranty_months}mo warranty</span></div>
        <div class="em-card-price-row">
          <span class="em-price-offer">${rupee(p.offer_price)}</span>
          <span class="em-price-mrp">${rupee(p.mrp)}</span>
          <span class="em-price-discount">${p.discount_percent}% off</span>
        </div>
        ${p.stock > 0 && p.stock <= 10 ? `<div class="em-card-stock">Only ${p.stock} left!</div>` : ""}
        <div class="em-card-actions" data-actions>
          ${cardActionsHtml(p, qty, outOfStock)}
        </div>
      </div>
    </div>`;
  }

  function cardActionsHtml(p, qty, outOfStock) {
    if (outOfStock) {
      return `<button class="em-btn em-btn-outline" data-notify="${p.id}" style="flex:1;justify-content:center;"><i class="bi bi-bell-fill"></i> Notify Me</button>`;
    }
    if (qty > 0) {
      return `
        <div class="em-qty-stepper">
          <button data-dec="${p.id}">−</button>
          <span>${qty}</span>
          <button data-inc="${p.id}">+</button>
        </div>
        <button class="em-btn em-btn-accent" data-buynow="${p.id}">Buy Now</button>`;
    }
    return `
      <button class="em-btn em-btn-outline" data-add="${p.id}"><i class="bi bi-cart-plus"></i> Add</button>
      <button class="em-btn em-btn-accent" data-buynow="${p.id}">Buy Now</button>`;
  }

  function refreshCardActions(id) {
    const card = document.querySelector(`.em-card[data-id="${id}"]`);
    if (!card) return;
    const p = state.products.find((x) => x.id == id);
    if (!p) return;
    const qty = state.cart[id] || 0;
    card.querySelector("[data-actions]").innerHTML = cardActionsHtml(p, qty, p.stock <= 0);
  }

  function renderRow(elId, list, isFlash) {
    const el = document.getElementById(elId);
    if (!list.length) {
      el.innerHTML = `<p class="text-muted small">No items right now.</p>`;
      return;
    }
    el.innerHTML = list.map(productCard).join("");
  }

  function renderGrid(list) {
    const el = document.getElementById("productGrid-inner");
    const empty = document.getElementById("emptyState");
    if (!list.length) {
      el.innerHTML = "";
      empty.classList.remove("d-none");
      return;
    }
    empty.classList.add("d-none");
    el.innerHTML = list.map(productCard).join("");
  }

  function renderCoupons() {
    const el = document.getElementById("couponSuggestions");
    el.innerHTML = state.meta.coupons
      .map(
        (c) => `
      <div class="em-coupon-chip" data-code="${c.code}">
        <span>${c.discount_type === "percent" ? c.discount_value + "% OFF" : rupee(c.discount_value) + " OFF"} on ₹${c.min_cart_value}+</span>
        <strong>${c.code}</strong>
      </div>`
      )
      .join("");
    $$(".em-coupon-chip").forEach((chip) =>
      chip.addEventListener("click", () => {
        $("#couponInput").value = chip.dataset.code;
        applyCoupon();
      })
    );
  }

  // ------------------------------------------------------------ flash timer
  function startFlashTimer() {
    const end = new Date(state.meta.flash_sale_end).getTime();
    function tick() {
      const diff = Math.max(0, end - Date.now());
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      $("#tHours").textContent = String(h).padStart(2, "0");
      $("#tMinutes").textContent = String(m).padStart(2, "0");
      $("#tSeconds").textContent = String(s).padStart(2, "0");
    }
    tick();
    setInterval(tick, 1000);
  }

  // ------------------------------------------------------------------ cart
  function saveCart() {
    localStorage.setItem("em_cart", JSON.stringify(state.cart));
  }

  function findProduct(id) {
    return state.products.find((p) => p.id == id);
  }

  function changeQty(id, delta) {
    const p = findProduct(id);
    if (!p) return;
    const current = state.cart[id] || 0;
    let next = current + delta;
    if (next < 0) next = 0;
    if (next > p.stock) next = p.stock;
    if (next === 0) delete state.cart[id];
    else state.cart[id] = next;
    saveCart();
    refreshCardActions(id);
    renderCartSummary();
  }

  function removeFromCart(id) {
    delete state.cart[id];
    saveCart();
    refreshCardActions(id);
    renderCartSummary();
  }

  // -------------------------------------------------------- discount engine
  function bestQuantityDiscountPercent(qty) {
    const rule = state.meta.quantity_rules
      .filter((r) => qty >= r.min_qty)
      .sort((a, b) => b.extra_percent - a.extra_percent)[0];
    return rule ? rule.extra_percent : 0;
  }

  function bestCartTierPercent(subtotal) {
    const rule = state.meta.cart_rules
      .filter((r) => subtotal >= r.min_value)
      .sort((a, b) => b.percent - a.percent)[0];
    return rule || null;
  }

  function couponDiscountAmount(subtotal) {
    if (!state.appliedCoupon) return 0;
    const c = state.appliedCoupon;
    if (subtotal < c.min_cart_value) return 0;
    if (c.discount_type === "percent") {
      let amt = (subtotal * c.discount_value) / 100;
      if (c.max_discount) amt = Math.min(amt, c.max_discount);
      return amt;
    }
    return Math.min(c.discount_value, subtotal);
  }

  function computeCartTotals() {
    const items = Object.entries(state.cart).map(([id, qty]) => {
      const p = findProduct(id);
      return { p, qty };
    }).filter((x) => x.p);

    let totalMrp = 0, totalBase = 0, totalQtyDiscount = 0;
    items.forEach(({ p, qty }) => {
      totalMrp += p.mrp * qty;
      const lineBase = p.offer_price * qty;
      totalBase += lineBase;
      const pct = bestQuantityDiscountPercent(qty);
      totalQtyDiscount += (lineBase * pct) / 100;
    });

    const subtotalAfterQty = totalBase - totalQtyDiscount;
    const tier = bestCartTierPercent(subtotalAfterQty);
    const tierDiscount = tier ? (subtotalAfterQty * tier.percent) / 100 : 0;
    const couponAmt = couponDiscountAmount(subtotalAfterQty);
    const cartDiscount = Math.max(tierDiscount, couponAmt);
    const usedCoupon = couponAmt > tierDiscount && state.appliedCoupon;

    const payable = Math.max(0, subtotalAfterQty - cartDiscount);
    const productDiscount = totalMrp - totalBase;
    const totalSaved = totalMrp - payable;

    return { items, totalMrp, totalBase, productDiscount, totalQtyDiscount, cartDiscount, payable, totalSaved, subtotalAfterQty, tier, usedCoupon };
  }

  function renderCartSummary() {
    const totals = computeCartTotals();
    const count = Object.values(state.cart).reduce((a, b) => a + b, 0);
    $("#navCartCount").textContent = count;

    // cart items list
    const itemsEl = $("#cartItems");
    if (!totals.items.length) {
      itemsEl.innerHTML = `<div class="em-cart-empty">Your cart is empty. Add products to see live savings.</div>`;
      $("#savingsBox").style.display = "none";
      $("#checkoutBtn").disabled = true;
    } else {
      itemsEl.innerHTML = totals.items
        .map(
          ({ p, qty }) => `
        <div class="em-cart-item" data-cart-id="${p.id}">
          <img src="${p.image_url}" alt="${p.name}">
          <div class="em-cart-item-info">
            <div class="em-cart-item-name">${p.name}</div>
            <div class="em-cart-item-price">${rupee(p.offer_price)} × ${qty}</div>
          </div>
          <div class="em-cart-item-controls">
            <button data-cart-dec="${p.id}">−</button>
            <span>${qty}</span>
            <button data-cart-inc="${p.id}">+</button>
          </div>
          <button class="em-cart-remove" data-cart-remove="${p.id}"><i class="bi bi-trash3"></i></button>
        </div>`
        )
        .join("");
      $("#savingsBox").style.display = "block";
      $("#checkoutBtn").disabled = false;
    }

    $("#sumMrp").textContent = rupee(totals.totalMrp);
    $("#sumProductDiscount").textContent = "-" + rupee(totals.productDiscount);
    $("#sumQtyDiscount").textContent = "-" + rupee(totals.totalQtyDiscount);
    $("#sumCartDiscount").textContent = "-" + rupee(totals.cartDiscount);
    $("#sumPayable").textContent = rupee(totals.payable);
    $("#sumTotalSaved").textContent = rupee(totals.totalSaved);

    // cart value progress + tier list
    const rules = [...state.meta.cart_rules].sort((a, b) => a.min_value - b.min_value);
    const maxTier = rules[rules.length - 1];
    const pct = maxTier ? Math.min(100, (totals.subtotalAfterQty / maxTier.min_value) * 100) : 0;
    $("#cartValueFill").style.width = pct + "%";
    $("#cartTierList").innerHTML = rules
      .map((r) => {
        const reached = totals.subtotalAfterQty >= r.min_value;
        const isCurrentBest = totals.tier && totals.tier.min_value === r.min_value && !totals.usedCoupon;
        const cls = isCurrentBest ? "em-tier-active" : reached ? "em-tier-done" : "";
        return `<li class="${cls}"><span>Spend ₹${r.min_value.toLocaleString("en-IN")}+</span><span>${r.percent}% off ${reached ? "✓" : ""}</span></li>`;
      })
      .join("");

    // mobile offcanvas mirror
    $("#mobileCartBody").innerHTML = itemsEl.innerHTML || `<div class="em-cart-empty">Cart is empty.</div>`;

    bindCartItemControls();
  }

  function bindCartItemControls() {
    $$("[data-cart-inc]").forEach((b) => b.addEventListener("click", () => changeQty(b.dataset.cartInc, 1)));
    $$("[data-cart-dec]").forEach((b) => b.addEventListener("click", () => changeQty(b.dataset.cartDec, -1)));
    $$("[data-cart-remove]").forEach((b) => b.addEventListener("click", () => removeFromCart(b.dataset.cartRemove)));
  }

  // -------------------------------------------------------------- coupons
  function applyCoupon() {
    const code = $("#couponInput").value.trim().toUpperCase();
    const msg = $("#couponMsg");
    if (!code) return;
    const coupon = state.meta.coupons.find((c) => c.code === code);
    if (!coupon) {
      msg.textContent = "Invalid coupon code.";
      msg.className = "em-coupon-msg err";
      return;
    }
    const totals = computeCartTotals();
    if (totals.subtotalAfterQty < coupon.min_cart_value) {
      msg.textContent = `Add items worth ₹${coupon.min_cart_value - Math.round(totals.subtotalAfterQty)} more to use ${code}.`;
      msg.className = "em-coupon-msg err";
      return;
    }
    state.appliedCoupon = coupon;
    msg.textContent = `${code} applied successfully!`;
    msg.className = "em-coupon-msg ok";
    renderCartSummary();
  }

  // ------------------------------------------------------------- checkout
  async function performCheckout() {
    const totals = computeCartTotals();
    if (!totals.items.length) return;
    const items = totals.items.map(({ p, qty }) => ({ id: p.id, qty }));
    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items }),
    });
    const data = await res.json();
    if (data.order_id) {
      showToast(`🎉 Order ${data.order_id} placed! You saved ${rupee(totals.totalSaved)}.`);
      window.EMEffects && window.EMEffects.celebrateBig();
      state.cart = {};
      state.appliedCoupon = null;
      saveCart();
      $("#couponInput").value = "";
      $("#couponMsg").textContent = "";
      await loadInitialSections();
      renderCartSummary();
      const oc = bootstrap.Offcanvas.getInstance($("#cartOffcanvas"));
      if (oc) oc.hide();
    }
  }

  function showToast(text) {
    const toast = $("#orderToast");
    toast.innerHTML = `<i class="bi bi-check-circle-fill" style="color:var(--accent)"></i> ${text}`;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 3800);
  }

  // -------------------------------------------------------------- filters
  let searchDebounce;
  function applyFilters() {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(async () => {
      const params = {
        search: $("#navSearchInput").value.trim(),
        category: $("#categoryFilter").value,
        sort: $("#sortFilter").value,
        in_stock: $("#inStockOnly").checked ? "1" : "",
      };
      Object.keys(params).forEach((k) => !params[k] && delete params[k]);
      const list = await loadProducts(params);
      state.products = mergeProducts(list);
      renderGrid(list);
    }, 250);
  }

  function mergeProducts(list) {
    // keep full catalog reference for cart math even while grid is filtered
    const map = new Map(state.products.map((p) => [p.id, p]));
    list.forEach((p) => map.set(p.id, p));
    return Array.from(map.values());
  }

  // ---------------------------------------------------------------- events
  function bindGlobalEvents() {
    document.body.addEventListener("click", (e) => {
      const add = e.target.closest("[data-add]");
      const inc = e.target.closest("[data-inc]");
      const dec = e.target.closest("[data-dec]");
      const buy = e.target.closest("[data-buynow]");
      if (add) {
        changeQty(add.dataset.add, 1);
        window.EMEffects && window.EMEffects.celebrate(e.clientX, e.clientY);
        window.EMEffects && window.EMEffects.playSound("add");
      }
      if (inc) {
        changeQty(inc.dataset.inc, 1);
        window.EMEffects && window.EMEffects.playSound("pop");
      }
      if (dec) {
        changeQty(dec.dataset.dec, -1);
        window.EMEffects && window.EMEffects.playSound("remove");
      }
      const notify = e.target.closest("[data-notify]");
      if (notify) {
        showToast("🔔 We'll notify you the moment this is back in stock!");
        window.EMEffects && window.EMEffects.playSound("click");
      }
      if (buy) {
        const id = buy.dataset.buynow;
        if (!state.cart[id]) changeQty(id, 1);
        window.EMEffects && window.EMEffects.celebrate(e.clientX, e.clientY);
        performCheckout();
      }
    });

    $("#navSearchInput").addEventListener("input", applyFilters);
    $("#categoryFilter").addEventListener("change", applyFilters);
    $("#sortFilter").addEventListener("change", applyFilters);
    $("#inStockOnly").addEventListener("change", applyFilters);
    $("#applyCouponBtn").addEventListener("click", applyCoupon);
    $("#couponInput").addEventListener("keydown", (e) => e.key === "Enter" && applyCoupon());
    $("#checkoutBtn").addEventListener("click", performCheckout);
    $("#openCartBtn").addEventListener("click", () => {
      new bootstrap.Offcanvas($("#cartOffcanvas")).show();
    });
  }

  // ------------------------------------------------------------------ init
  async function init() {
    bindGlobalEvents();
    await loadMeta();
    await loadInitialSections();
    renderCartSummary();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
