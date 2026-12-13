(function () {
  const page = document.body.dataset.page || "home";
  const app = document.getElementById("app");
  let activeCategory = "All";
  let searchTerm = "";
  let pendingCheckoutOrder = null;
  try {
    pendingCheckoutOrder = JSON.parse(sessionStorage.getItem("goodfood-pending-order") || "null");
  } catch (error) {
    console.warn("Could not read the pending checkout:", error);
    sessionStorage.removeItem("goodfood-pending-order");
  }
  const escapeHtml = value => String(value == null ? "" : value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
  const imageUrl = product => {
    const image = product.image || "";
    if (/^\/uploads\/[a-zA-Z0-9._-]+$/.test(image)) return image;
    if (/^https:\/\/images\.unsplash\.com\/[a-zA-Z0-9_-]+$/.test(image)) {
      return `${image}?auto=format&fit=crop&w=720&q=85`;
    }
    return "";
  };
  const money = Shop.money;
  const deliveryFee = () => Number(GoodfoodData.deliveryFee || 0);
  const grandTotal = () => Shop.total() + deliveryFee();
  const nav = [
    ["home", "⌂", "Home", "index.html"], ["menu", "▦", "Menu", "index.html#menu"],
    ["history", "▤", "Orders", "history.html"], ["favorites", "♡", "Favorites", "favorites.html"]
  ];

  function shell(content) {
    app.innerHTML = `
      <div class="shop-shell">
        <aside class="sidebar">
          <a class="brand" href="index.html"><span class="brand-mark">g.</span><span>goodfood<span class="brand-dot">.</span></span></a>
          <div class="side-label">YOUR SPACE</div>
          <nav class="side-nav">${nav.map(([key, icon, label, href]) => `<a class="${(page === key || (key === "home" && page === "menu")) ? "active" : ""}" href="${href}"><span class="nav-icon">${icon}</span>${label}${key === "history" ? `<span class="nav-count">${Shop.orders().length || ""}</span>` : ""}</a>`).join("")}</nav>
          <div class="sidebar-bottom"><div class="help-card"><span class="help-icon">✳</span><strong>Need a hand?</strong><small>We’re always happy to help.</small><a href="mailto:hello@goodfood.example">Get in touch <span>↗</span></a></div><div class="side-foot">Made with care in Manila</div></div>
        </aside>
        <div class="shop-main">
          <header class="topbar"><a class="brand mobile-brand" href="index.html"><span class="brand-mark">g.</span><span>goodfood<span class="brand-dot">.</span></span></a><span class="top-greeting">Good food, good mood.</span><label class="top-search"><span>⌕</span><input id="global-search" type="search" placeholder="Search anything delicious" value="${escapeHtml(searchTerm)}"></label><a class="profile-link" href="${Shop.user() ? "history.html" : "login.html"}"><span class="avatar">${Shop.user() ? escapeHtml((Shop.user().name || "G").slice(0, 1).toUpperCase()) : "☺"}</span><span>${Shop.user() ? escapeHtml(Shop.user().name.split(" ")[0]) : "Sign in"}</span></a></header>
          <main class="content">${content}</main>
          <nav class="bottom-nav">${nav.map(([key, icon, label, href]) => `<a class="${(page === key || (key === "home" && page === "menu")) ? "active" : ""}" href="${href}"><span>${icon}</span><small>${label}</small></a>`).join("")}</nav>
        </div>
        ${page !== "cart" && page !== "checkout" && page !== "login" && page !== "register" ? `<a class="floating-cart" href="cart.html"><span class="cart-icon">♧</span><span class="float-label">Your bag</span><span class="float-count">${Shop.count()}</span><strong>${money(grandTotal())}</strong></a>` : ""}
        <div class="toast" id="toast" role="status"></div>
      </div>`;
  }

  function productCard(product) {
    const favorite = Shop.favorites().includes(product.id);
    const sold = product.stock === 0;
    return `<article class="product-card">
      <div class="product-image-wrap"><img class="product-image" src="${escapeHtml(imageUrl(product))}" alt="${escapeHtml(product.name)}" loading="lazy">
        ${product.tag ? `<span class="product-tag ${product.tag === "LOW STOCK" ? "tag-warning" : ""}">${escapeHtml(product.tag)}</span>` : ""}
        <button class="favorite-btn ${favorite ? "is-favorite" : ""}" data-favorite="${product.id}" aria-label="${favorite ? "Remove from" : "Add to"} favorites">${favorite ? "♥" : "♡"}</button>
      </div>
      <div class="product-info"><div class="product-meta"><span>${escapeHtml(product.category)}</span><span class="rating">★ ${escapeHtml(product.rating)}</span></div><h3>${escapeHtml(product.name)}</h3>
        <div class="product-buy"><strong>${money(product.price)}</strong><button class="add-btn" data-add="${product.id}" ${sold ? "disabled" : ""} aria-label="Add ${escapeHtml(product.name)} to cart">${sold ? "Sold out" : "+"}</button></div>
      </div></article>`;
  }

  function renderHome() {
    const products = GoodfoodData.products.filter(product =>
      (activeCategory === "All" || product.category === activeCategory) &&
      product.name.toLowerCase().includes(searchTerm.toLowerCase())
    );
    return `<section class="hero"><div class="hero-copy"><span class="eyebrow"><span class="live-dot"></span> A LITTLE FRESHNESS, EVERY DAY</span><h1>Good food.<br><em>Good mood.</em></h1><p>Thoughtful, feel-good food made fresh and delivered straight to your door.</p><a class="button button-dark" href="#menu">Explore the menu <span>↘</span></a><div class="hero-proof"><span class="proof-avatars"><i>J</i><i>M</i><i>A</i></span><span><strong>2,400+</strong> happy food people</span><span class="proof-stars">★★★★★</span></div></div><div class="hero-art"><img src="https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=1000&q=90" alt="Freshly prepared colorful meal"><div class="hero-note"><span>✦</span><div><strong>Freshly made</strong><small>with the good stuff</small></div></div><div class="hero-sticker">FRESH<br>FEELS<br>GOOD</div></div></section>
      <section class="menu-section" id="menu"><div class="section-heading"><div><span class="eyebrow">THE GOOD STUFF</span><h2>Made for your cravings<span class="green-dot">.</span></h2></div><a class="text-link" href="#menu">See everything <span>→</span></a></div>
      <div class="category-row">${GoodfoodData.categories.map(category => `<button class="category-chip ${activeCategory === category ? "selected" : ""}" data-category="${escapeHtml(category)}">${category === "All" ? "✳" : category === "Meals" ? "◉" : category === "Drinks" ? "◌" : "◇"} <span>${escapeHtml(category)}</span></button>`).join("")}<span class="result-count">${products.length} delicious picks</span></div>
      <div class="product-grid">${products.length ? products.map(productCard).join("") : `<div class="empty-state"><span>⌕</span><h3>No bites found</h3><p>Try another search or category.</p></div>`}</div></section>`;
  }

  function renderCart() {
    const items = Shop.cartItems();
    return `<div class="page-heading"><div><span class="eyebrow">YOUR GOOD STUFF</span><h1>Your bag<span class="green-dot">.</span></h1><p>${Shop.count()} lovely ${Shop.count() === 1 ? "item" : "items"} waiting for you</p></div><a class="text-link" href="index.html">← Keep browsing</a></div>
      ${items.length ? `<div class="cart-layout"><section class="cart-items">${items.map(({ product, quantity }) => `<article class="cart-row"><img src="${escapeHtml(imageUrl(product))}" alt="${escapeHtml(product.name)}"><div class="cart-product"><span>${escapeHtml(product.category)}</span><h3>${escapeHtml(product.name)}</h3><strong>${money(product.price)}</strong></div><div class="quantity-control"><button data-quantity="${product.id}" data-change="-1" aria-label="Decrease quantity">−</button><span>${quantity}</span><button data-quantity="${product.id}" data-change="1" aria-label="Increase quantity">+</button></div><strong class="row-total">${money(product.price * quantity)}</strong><button class="remove-btn" data-remove="${product.id}" aria-label="Remove ${escapeHtml(product.name)}">×</button></article>`).join("")}</section>
      <aside class="summary-card"><span class="eyebrow">THE TOTAL</span><h2>Almost yours!</h2><div class="summary-line"><span>Subtotal</span><strong>${money(Shop.total())}</strong></div><div class="summary-line"><span>Delivery</span><strong class="${deliveryFee() ? "" : "delivery-free"}">${deliveryFee() ? money(deliveryFee()) : "FREE"}</strong></div><div class="summary-line total-line"><span>Total</span><strong>${money(grandTotal())}</strong></div><a class="button button-dark button-full" href="checkout.html">Continue to checkout <span>→</span></a><p class="secure-note">♧ &nbsp; A little treat, on its way soon</p></aside></div>` : `<div class="empty-panel"><div class="empty-illustration">♧</div><h2>Your bag is taking a nap</h2><p>Find something delicious to wake it up.</p><a class="button button-dark" href="index.html#menu">Browse the menu <span>→</span></a></div>`}`;
  }

  function renderCheckout() {
    if (!Shop.count()) return `<div class="empty-panel"><div class="empty-illustration">♧</div><h2>Nothing to check out just yet</h2><p>Add a few fresh favorites to your bag first.</p><a class="button button-dark" href="index.html#menu">Explore the menu <span>→</span></a></div>`;
    return `<div class="page-heading"><div><span class="eyebrow">THE LAST LITTLE STEP</span><h1>Make it yours<span class="green-dot">.</span></h1><p>We’ll get the good stuff right to your door.</p></div><a class="text-link" href="cart.html">← Back to bag</a></div>
      <form class="checkout-layout" id="checkout-form"><section class="checkout-form-card"><div class="form-section"><div class="form-title"><span>01</span><div><h2>Where to?</h2><p>Your delivery details</p></div></div><div class="field-grid"><label class="field"><span>Full name</span><input name="name" required value="${escapeHtml(Shop.user() ? Shop.user().name : "")}" placeholder="Your name"></label><label class="field"><span>Phone number</span><input name="phone" required type="tel" value="${escapeHtml(Shop.user() ? Shop.user().phone || "" : "")}" placeholder="+63 9XX XXX XXXX"></label><label class="field field-wide"><span>Delivery address</span><input name="address" required maxlength="500" placeholder="House number, street, barangay"></label><label class="field field-wide"><span>Delivery notes <small>(optional)</small></span><textarea name="notes" rows="3" maxlength="1000" placeholder="Gate code, landmarks, or anything we should know"></textarea></label></div></div>
        <div class="form-section"><div class="form-title"><span>02</span><div><h2>How would you like to pay?</h2><p>Online payment opens PayMongo checkout</p></div></div><div class="payment-options"><label class="payment-option"><input type="radio" name="payment" value="gcash" checked><span class="payment-symbol gcash">G</span><span><strong>GCash</strong><small>Pay online</small></span><i></i></label><label class="payment-option"><input type="radio" name="payment" value="paymaya"><span class="payment-symbol maya">M</span><span><strong>Maya</strong><small>Pay online</small></span><i></i></label><label class="payment-option"><input type="radio" name="payment" value="qrph"><span class="payment-symbol cash">QR</span><span><strong>QR Ph</strong><small>Pay online</small></span><i></i></label><label class="payment-option"><input type="radio" name="payment" value="card"><span class="payment-symbol maya">C</span><span><strong>Card</strong><small>Pay online</small></span><i></i></label><label class="payment-option"><input type="radio" name="payment" value="cash_on_delivery"><span class="payment-symbol cash">₱</span><span><strong>Cash on delivery</strong><small>Pay when it arrives</small></span><i></i></label></div></div><div class="form-error" id="checkout-error" role="alert"></div></section>
        <aside class="summary-card checkout-summary"><span class="eyebrow">YOUR ORDER</span><h2>A lovely little bundle</h2><div class="checkout-items">${Shop.cartItems().map(({ product, quantity }) => `<div><span>${quantity} × ${escapeHtml(product.name)}</span><strong>${money(product.price * quantity)}</strong></div>`).join("")}</div><div class="summary-line"><span>Subtotal</span><strong>${money(Shop.total())}</strong></div><div class="summary-line"><span>Delivery</span><strong class="${deliveryFee() ? "" : "delivery-free"}">${deliveryFee() ? money(deliveryFee()) : "FREE"}</strong></div><div class="summary-line total-line"><span>Total</span><strong>${money(grandTotal())}</strong></div><button class="button button-dark button-full" type="submit">Place my order <span>→</span></button><p class="secure-note">Online payments are confirmed by PayMongo. Cash on delivery is paid upon arrival.</p></aside></form>`;
  }

  function renderHistory() {
    const orders = Shop.orders();
    return `<div class="page-heading"><div><span class="eyebrow">GOOD TIMES, REPLAYED</span><h1>Your orders<span class="green-dot">.</span></h1><p>Every good bite, all in one place.</p></div><a class="text-link" href="index.html#menu">Order something good <span>→</span></a></div>${orders.length ? `<div class="order-list">${orders.map(order => {
      const status = String(order.status || "").toLowerCase();
      const statusClass = /^[a-z_-]+$/.test(status) ? status : "pending";
      const statusLabel = status.charAt(0).toUpperCase() + status.slice(1);
      return `<article class="order-card"><div class="order-top"><div><span class="order-id">ORDER #${escapeHtml(order.id)}</span><span class="order-date">${escapeHtml(new Date(order.createdAt).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" }))}</span></div><span class="status-pill status-${statusClass}">${escapeHtml(statusLabel)}</span></div><div class="order-lines">${order.items.map(item => `<span>${Number(item.quantity)} × ${escapeHtml(item.name)}</span>`).join("")}</div><div class="order-bottom"><span>${escapeHtml(order.payment)} · ${escapeHtml(order.address)}</span><strong>${money(order.total)}</strong><button class="reorder-btn" data-reorder="${escapeHtml(order.id)}">Order again ↗</button>${status === "pending" ? `<button class="reorder-btn" data-cancel="${escapeHtml(order.id)}">Cancel order</button>` : ""}</div></article>`;
    }).join("")}</div>` : `<div class="empty-panel"><div class="empty-illustration">▤</div><h2>Your next favorite is out there</h2><p>${Shop.user() ? "Your order history will show up here once you’ve had your first bite." : "Sign in to see your orders and favorites."}</p><a class="button button-dark" href="${Shop.user() ? "index.html#menu" : "login.html"}">${Shop.user() ? "Find your first favorite" : "Sign in"} <span>→</span></a></div>`}`;
  }

  function renderFavorites() {
    const favorites = GoodfoodData.products.filter(product => Shop.favorites().includes(product.id));
    return `<div class="page-heading"><div><span class="eyebrow">SAVED WITH LOVE</span><h1>Your favorites<span class="green-dot">.</span></h1><p>The good ones you want to come back to.</p></div><a class="text-link" href="index.html#menu">Discover more <span>→</span></a></div>${favorites.length ? `<div class="product-grid">${favorites.map(productCard).join("")}</div>` : `<div class="empty-panel"><div class="empty-illustration">♡</div><h2>Save room for the good stuff</h2><p>Tap the little heart on anything you love and it’ll be waiting here.</p><a class="button button-dark" href="index.html#menu">Explore the menu <span>→</span></a></div>`}`;
  }

  function renderAuth(register) {
    return `<div class="auth-layout"><div class="auth-art"><a class="brand" href="index.html"><span class="brand-mark">g.</span><span>goodfood<span class="brand-dot">.</span></span></a><div><span class="eyebrow">A LITTLE GOODNESS, JUST FOR YOU</span><h1>${register ? "Make room<br>for <em>good.</em>" : "Good to<br><em>see you.</em>"}</h1><p>${register ? "Your next favorite meal is just around the corner." : "Your next feel-good meal is only a few clicks away."}</p></div><img src="https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=1000&q=85" alt="Fresh meal"></div><div class="auth-panel"><a class="back-link" href="index.html">← Back to the menu</a><div class="auth-form-wrap"><span class="eyebrow">${register ? "JOIN THE TABLE" : "WELCOME BACK"}</span><h2>${register ? "Let’s get to know you." : "Come on in."}</h2><p>${register ? "A few details and you’re all set." : "Sign in to pick up where you left off."}</p><form id="auth-form">${register ? `<label class="field"><span>Your name</span><input name="name" required autocomplete="name" maxlength="100" placeholder="e.g. Jamie Reyes"></label>` : ""}<label class="field"><span>Email or phone</span><input name="email" required autocomplete="username" placeholder="you@example.com or 09XX XXX XXXX"></label><label class="field"><span>Password</span><input name="password" required type="password" minlength="8" maxlength="72" autocomplete="${register ? "new-password" : "current-password"}" placeholder="At least 8 characters"></label><div class="form-error" id="form-error" role="alert"></div><button class="button button-dark button-full" type="submit">${register ? "Create my account" : "Sign in"} <span>→</span></button><p class="auth-switch">${register ? "Already at the table?" : "New around here?"} <a href="${register ? "login.html" : "register.html"}">${register ? "Sign in" : "Create an account"}</a></p></form></div></div></div>`;
  }

  const renderers = { home: renderHome, menu: renderHome, cart: renderCart, checkout: renderCheckout, history: renderHistory, favorites: renderFavorites, login: () => renderAuth(false), register: () => renderAuth(true) };

  function notify(message) {
    const toast = document.getElementById("toast");
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(window.toastTimer);
    window.toastTimer = setTimeout(() => toast.classList.remove("show"), 2300);
  }

  function refresh() {
    shell((renderers[page] || renderHome)());
    bindSearch();
  }

  function bindSearch() {
    const input = document.getElementById("global-search");
    if (input) input.addEventListener("input", event => {
      searchTerm = event.target.value;
      const cursor = event.target.selectionStart;
      const content = document.querySelector(".content");
      if (content && (page === "home" || page === "menu")) {
        content.innerHTML = renderHome();
        const next = document.getElementById("global-search");
        if (next) { next.value = searchTerm; next.focus(); next.setSelectionRange(cursor, cursor); }
      }
    });
  }

  async function initialize() {
    try {
      const [productData, categoryData, config] = await Promise.all([
        GoodfoodAPI.request("/products"),
        GoodfoodAPI.request("/categories"),
        GoodfoodAPI.request("/config")
      ]);
      GoodfoodData.products = productData.products;
      GoodfoodData.categories = ["All", ...categoryData.categories.map(category => category.name)];
      GoodfoodData.deliveryFee = config.deliveryFee;

      if (GoodfoodAPI.token()) {
        try {
          const profile = await GoodfoodAPI.request("/auth/me");
          GoodfoodAPI.setUser(profile.user);
          const [favoriteData, orderData] = await Promise.all([
            GoodfoodAPI.request("/favorites"),
            GoodfoodAPI.request("/orders")
          ]);
          Shop.saveFavorites(favoriteData.favorites.map(product => product.id));
          Shop.saveOrders(orderData.orders);
        } catch (error) {
          if (error.status !== 401) throw error;
        }
      }

      shell((renderers[page] || renderHome)());
      bindSearch();
      if (pendingCheckoutOrder && page === "checkout") {
        const payment = document.querySelector(`input[name="payment"][value="${pendingCheckoutOrder.paymentMethod}"]`);
        if (payment) payment.checked = true;
      }
      if (new URLSearchParams(location.search).get("placed")) {
        notify("Order placed — we’ll take it from here. ✨");
      } else if (new URLSearchParams(location.search).get("payment") === "return") {
        notify("Payment submitted. Your order will update after PayMongo confirms it.");
      } else if (new URLSearchParams(location.search).get("payment") === "cancelled") {
        notify("Checkout was cancelled. Your order is still pending.");
      }
    } catch (error) {
      shell(`<div class="empty-panel"><div class="empty-illustration">!</div><h2>We couldn’t load the store</h2><p>${escapeHtml(error.message)}</p><button class="button button-dark" data-retry>Try again</button></div>`);
      document.querySelector("[data-retry]").addEventListener("click", initialize);
    }
  }

  app.addEventListener("click", async event => {
    const add = event.target.closest("[data-add]");
    const favorite = event.target.closest("[data-favorite]");
    const category = event.target.closest("[data-category]");
    const quantity = event.target.closest("[data-quantity]");
    const remove = event.target.closest("[data-remove]");
    const reorder = event.target.closest("[data-reorder]");
    const cancel = event.target.closest("[data-cancel]");
    if (category) { activeCategory = category.dataset.category; refresh(); }
    if (add) {
      const success = Shop.add(add.dataset.add);
      notify(success ? "A little good stuff added to your bag!" : "Sorry, that one is out of stock.");
      refresh();
    }
    if (favorite) {
      try {
        const id = Number(favorite.dataset.favorite);
        const favorites = Shop.favorites();
        const isFavorite = favorites.includes(id);
        if (GoodfoodAPI.token()) {
          await GoodfoodAPI.request(`/favorites/${id}`, { method: isFavorite ? "DELETE" : "POST" });
          Shop.saveFavorites(isFavorite ? favorites.filter(item => item !== id) : [...favorites, id]);
        } else {
          Shop.toggleFavorite(id);
        }
        refresh();
      } catch (error) {
        notify(error.message);
      }
    }
    if (quantity) {
      const id = quantity.dataset.quantity;
      const current = Shop.cart()[id] || 0;
      if (!Shop.setQuantity(id, current + Number(quantity.dataset.change))) notify("That’s all we have in stock right now.");
      refresh();
    }
    if (remove) { Shop.remove(remove.dataset.remove); refresh(); notify("Removed from your bag."); }
    if (reorder) {
      const order = Shop.orders().find(item => item.id === reorder.dataset.reorder);
      if (order) {
        const cart = Shop.cart();
        order.items.forEach(item => {
          const product = GoodfoodData.products.find(entry => entry.id === item.id);
          if (product && product.stock > (cart[item.id] || 0)) cart[item.id] = Math.min(product.stock, (cart[item.id] || 0) + item.quantity);
        });
        Shop.saveCart(cart);
        window.location.href = "cart.html";
      }
    }
    if (cancel) {
      if (!confirm("Cancel this unpaid order?")) return;
      try {
        await GoodfoodAPI.request(`/orders/${encodeURIComponent(cancel.dataset.cancel)}/cancel`, { method: "PATCH" });
        const orderData = await GoodfoodAPI.request("/orders");
        Shop.saveOrders(orderData.orders);
        refresh();
        notify("Your order was cancelled.");
      } catch (error) {
        notify(error.message);
      }
    }
  });

  app.addEventListener("submit", async event => {
    if (event.target.id === "checkout-form") {
      event.preventDefault();
      const form = event.target;
      const errorBox = document.getElementById("checkout-error");
      const submit = form.querySelector('button[type="submit"]');
      errorBox.textContent = "";
      submit.disabled = true;
      const data = new FormData(event.target);
      try {
        if (!GoodfoodAPI.token()) {
          window.location.href = "login.html";
          return;
        }
        const selectedPayment = String(data.get("payment"));
        if (pendingCheckoutOrder && pendingCheckoutOrder.paymentMethod !== selectedPayment) {
          throw new Error("This order was already created with a different payment method. Cancel it from order history to start over.");
        }
        if (!pendingCheckoutOrder) {
          const requestKey = sessionStorage.getItem("goodfood-order-request-key") || crypto.randomUUID();
          sessionStorage.setItem("goodfood-order-request-key", requestKey);
          const orderData = await GoodfoodAPI.request("/orders", {
            method: "POST",
            headers: { "Idempotency-Key": requestKey },
            body: {
              recipientName: data.get("name"),
              phone: data.get("phone"),
              address: data.get("address"),
              notes: data.get("notes"),
              paymentMethod: selectedPayment,
              items: Shop.cartItems().map(({ product, quantity }) => ({
                productId: product.id,
                quantity
              }))
            }
          });
          pendingCheckoutOrder = {
            orderId: orderData.order.id,
            paymentMethod: orderData.order.paymentMethod
          };
          sessionStorage.setItem("goodfood-pending-order", JSON.stringify(pendingCheckoutOrder));
          sessionStorage.removeItem("goodfood-order-request-key");
        }

        if (pendingCheckoutOrder.paymentMethod === "cash_on_delivery") {
          Shop.saveCart({});
          sessionStorage.removeItem("goodfood-pending-order");
          const orderData = await GoodfoodAPI.request("/orders");
          Shop.saveOrders(orderData.orders);
          window.location.href = "history.html?placed=1";
          return;
        }
        const paymentData = await GoodfoodAPI.request("/payments/checkout", {
          method: "POST",
          body: { orderId: pendingCheckoutOrder.orderId }
        });
        Shop.saveCart({});
        sessionStorage.removeItem("goodfood-pending-order");
        window.location.assign(paymentData.checkoutUrl);
      } catch (error) {
        errorBox.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    }
    if (event.target.id === "auth-form") {
      event.preventDefault();
      const data = new FormData(event.target);
      const register = page === "register";
      const errorBox = document.getElementById("form-error");
      const submit = event.target.querySelector('button[type="submit"]');
      errorBox.textContent = "";
      submit.disabled = true;
      try {
        const result = await GoodfoodAPI.request(register ? "/auth/register" : "/auth/login", {
          method: "POST",
          body: {
            ...(register ? { name: data.get("name") } : {}),
            identifier: data.get("email"),
            password: data.get("password")
          }
        });
        GoodfoodAPI.setSession(result.token, result.user);
        if (result.user.role === "admin") {
          window.location.href = "/admin/dashboard.html";
        } else {
          window.location.href = "index.html";
        }
      } catch (error) {
        errorBox.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    }
  });

  initialize();
})();
