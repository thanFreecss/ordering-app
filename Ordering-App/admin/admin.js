(function () {
  const page = document.body.dataset.page;
  const root = document.getElementById("admin-app");
  const money = amount => new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 2
  }).format(Number(amount) || 0);
  const escapeHtml = value => String(value == null ? "" : value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
  const icon = name => `<span class="material-symbols-rounded">${name}</span>`;
  const menu = [
    ["dashboard", "dashboard", "Dashboard", "dashboard.html"],
    ["orders", "receipt_long", "Orders", "orders.html"],
    ["products", "inventory_2", "Products", "products.html"]
  ];
  const statusLabels = {
    pending: "Pending",
    paid: "Paid",
    preparing: "Preparing",
    delivered: "Delivered",
    cancelled: "Cancelled",
    expired: "Expired"
  };
  let adminUser = null;
  let products = [];
  let orders = [];
  let categories = [];
  let sales = { revenue: 0, orderCount: 0, pendingOrders: 0, lowStockItems: 0, series: [], topProducts: [] };
  let period = "week";
  let orderFilter = "all";
  let productFilter = "all";
  let searchText = "";
  let sortBy = "name";

  async function request(path, options = {}) {
    const headers = { Accept: "application/json", ...(options.headers || {}) };
    let body = options.body;
    if (body !== undefined && !(body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(body);
    }
    const token = sessionStorage.getItem("goodfood-auth-token");
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(`/api${path}`, { ...options, headers, body });
    let result = null;
    if (response.status !== 204) {
      const contentType = response.headers.get("content-type") || "";
      if (contentType.includes("application/json")) result = await response.json();
      else if (response.ok) throw new Error("The server returned an unexpected response.");
    }
    if (!response.ok) {
      if (response.status === 401) {
        sessionStorage.removeItem("goodfood-auth-token");
        sessionStorage.removeItem("goodfood-auth-user");
      }
      const error = new Error(result && result.error || "The request could not be completed.");
      error.status = response.status;
      throw error;
    }
    return result;
  }

  const image = product => {
    const source = product.image || "";
    if (/^\/uploads\/[a-zA-Z0-9._-]+$/.test(source)) return source;
    if (/^https:\/\/images\.unsplash\.com\/[a-zA-Z0-9_-]+$/.test(source)) {
      return `${source}?auto=format&fit=crop&w=140&h=120&q=75`;
    }
    return "";
  };

  function toast(message) {
    const bar = document.getElementById("snackbar");
    if (!bar) return;
    bar.textContent = message;
    bar.classList.add("show");
    clearTimeout(window.snackTimer);
    window.snackTimer = setTimeout(() => bar.classList.remove("show"), 2400);
  }

  function frame(content) {
    const title = page === "dashboard" ? "Dashboard" : page === "orders" ? "Orders" : "Products";
    root.innerHTML = `<div class="admin-layout"><aside class="admin-drawer" id="drawer"><a class="admin-brand" href="dashboard.html"><span class="admin-brand-mark">g.</span><span>goodfood<small>ADMIN CONSOLE</small></span></a><div class="drawer-section">WORKSPACE</div><nav class="drawer-nav">${menu.map(([key, symbol, label, href]) => `<a href="${href}" class="${page === key ? "active" : ""}">${icon(symbol)}${label}${key === "orders" ? `<span class="drawer-badge">${orders.filter(order => order.status === "pending").length || ""}</span>` : ""}</a>`).join("")}</nav><div class="drawer-section">STORE</div><nav class="drawer-nav"><a href="products.html#categories">${icon("category")}Categories</a><a href="dashboard.html">${icon("monitoring")}Sales</a></nav><div class="drawer-bottom"><nav class="drawer-nav"><a href="#settings" data-inert>${icon("settings")}Settings</a><a href="/" data-inert>${icon("open_in_new")}View storefront</a><a href="#logout" data-logout>${icon("logout")}Sign out</a></nav><div class="admin-profile"><span class="admin-avatar">${escapeHtml((adminUser.name || "A").split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase())}</span><span><strong>${escapeHtml(adminUser.name)}</strong><small>Store administrator</small></span></div></div></aside><div class="scrim" id="scrim"></div><div class="admin-main"><header class="admin-topbar"><button class="menu-button" id="menu-toggle" aria-label="Open navigation">${icon("menu")}</button><h1>${title}</h1><div class="top-spacer"></div><label class="admin-search">${icon("search")}<input id="header-search" placeholder="Search ${page === "products" ? "products" : "orders"}" value="${escapeHtml(searchText)}"></label><button class="top-icon" aria-label="Notifications">${icon("notifications")}<span class="notification-dot"></span></button><span class="top-user">${escapeHtml((adminUser.name || "A").split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase())}</span></header><main class="admin-content">${content}</main></div><div class="snackbar" id="snackbar" role="status"></div><div id="dialog-root"></div></div>`;
    bindFrame();
  }

  function bindFrame() {
    const toggle = document.getElementById("menu-toggle");
    const drawer = document.getElementById("drawer");
    const scrim = document.getElementById("scrim");
    if (toggle) toggle.onclick = () => drawer.classList.toggle("open");
    if (scrim) scrim.onclick = () => drawer.classList.remove("open");
    const search = document.getElementById("header-search");
    if (search) search.oninput = () => {
      searchText = search.value;
      const cursor = search.selectionStart;
      render();
      const nextSearch = document.getElementById("header-search");
      if (nextSearch) {
        nextSearch.focus();
        nextSearch.setSelectionRange(cursor, cursor);
      }
    };
    root.querySelectorAll("[data-inert]").forEach(link => link.onclick = event => event.preventDefault());
    const logout = root.querySelector("[data-logout]");
    if (logout) logout.onclick = event => {
      event.preventDefault();
      sessionStorage.removeItem("goodfood-auth-token");
      sessionStorage.removeItem("goodfood-auth-user");
      window.location.href = "/login.html";
    };
  }

  function statusClass(status) {
    return statusLabels[status] ? status : "pending";
  }

  function nextStatus(order) {
    if (order.status === "paid" ||
        (order.status === "pending" && order.method === "cash_on_delivery")) {
      return "preparing";
    }
    if (order.status === "preparing") return "delivered";
    return null;
  }

  function orderRow(order, mobile) {
    const next = nextStatus(order);
    const label = statusLabels[order.status] || "Pending";
    const buttons = `${next ? `<button class="table-action" data-next-status="${escapeHtml(order.id)}" data-next="${next}">Mark ${statusLabels[next].toLowerCase()}</button>` : ""}${order.status === "pending" ? `<button class="table-action" data-cancel-order="${escapeHtml(order.id)}">Cancel</button>` : ""}`;
    return mobile
      ? `<article class="mobile-order-card"><div class="order-card-top"><span class="order-number">#${escapeHtml(order.id)}</span><span class="status-badge ${statusClass(order.status)}">${label}</span></div><div class="customer-cell" style="margin-top:9px"><span class="customer-avatar">${escapeHtml(order.initials)}</span>${escapeHtml(order.customer)}</div><div class="mobile-meta"><span>${escapeHtml(order.time)}</span><strong>${money(order.total)}</strong></div><div class="mobile-meta">${escapeHtml(order.items)}</div><div class="order-actions">${buttons}</div></article>`
      : `<tr><td class="order-number">#${escapeHtml(order.id)}</td><td><span class="customer-cell"><span class="customer-avatar">${escapeHtml(order.initials)}</span>${escapeHtml(order.customer)}</span></td><td>${escapeHtml(order.time)}</td><td>${escapeHtml(order.items)}</td><td>${money(order.total)}</td><td><span class="status-badge ${statusClass(order.status)}">${label}</span></td><td>${buttons || `<button class="ellipsis" aria-label="No more actions">⋮</button>`}</td></tr>`;
  }

  function orderTable(recentOnly) {
    const matches = orders.filter(order =>
      (orderFilter === "all" || order.status === orderFilter) &&
      `${order.id} ${order.customer}`.toLowerCase().includes(searchText.toLowerCase())
    );
    const visible = recentOnly ? matches.slice(0, 5) : matches;
    const filters = ["all", "pending", "paid", "preparing", "delivered", "cancelled", "expired"];
    return `<section class="admin-card ${recentOnly ? "recent-section" : ""}"><div class="card-heading"><div><h3>${recentOnly ? "Recent orders" : "All orders"}</h3><p>${recentOnly ? "Keep an eye on what’s cooking" : `${matches.length} orders in your store`}</p></div>${recentOnly ? `<a class="table-action" href="orders.html">View all</a>` : ""}</div>${!recentOnly ? `<div class="table-toolbar order-toolbar"><div class="filter-row">${filters.map(item => `<button class="filter-chip ${orderFilter === item ? "active" : ""}" data-order-filter="${item}">${item === "all" ? "All" : statusLabels[item]}${item === "pending" ? ` (${orders.filter(order => order.status === "pending").length})` : ""}</button>`).join("")}</div></div>` : ""}${matches.length ? `<div class="table-wrap orders-table-wrap"><table><thead><tr><th>ORDER</th><th>CUSTOMER</th><th>TIME</th><th>ITEMS</th><th>TOTAL</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>${visible.map(order => orderRow(order, false)).join("")}</tbody></table></div><div class="mobile-order-cards">${visible.map(order => orderRow(order, true)).join("")}</div>${!recentOnly ? `<div class="pagination"><span>1–${visible.length} of ${matches.length}</span></div>` : ""}` : `<div class="product-empty">No orders match your filters.</div>`}</section>`;
  }

  function dashboard() {
    const top = sales.topProducts || [];
    const series = sales.series || [];
    const maximum = Math.max(0, ...series.map(item => Number(item.revenue)));
    const periodLabel = period.charAt(0).toUpperCase() + period.slice(1);
    return `<div class="page-intro"><div><h2>Good ${new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", hour: "numeric" }).format(new Date()).toLowerCase().includes("am") ? "morning" : "day"}, ${escapeHtml(adminUser.name.split(" ")[0])} <span>☀</span></h2><p>Here’s what’s happening with your store.</p></div><span class="intro-date">${icon("calendar_today")} ${escapeHtml(new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", dateStyle: "full" }).format(new Date()))}</span></div>
      <section class="kpi-grid"><article class="kpi-card"><div class="kpi-top"><span>${periodLabel} revenue</span><span class="kpi-icon">${icon("payments")}</span></div><div class="kpi-value">${money(sales.revenue)}</div><div class="kpi-foot"><span>Asia/Manila</span></div></article><article class="kpi-card"><div class="kpi-top"><span>Paid orders</span><span class="kpi-icon">${icon("receipt_long")}</span></div><div class="kpi-value">${Number(sales.orderCount)}</div><div class="kpi-foot"><span>${periodLabel.toLowerCase()} to date</span></div></article><article class="kpi-card"><div class="kpi-top"><span>Pending orders</span><span class="kpi-icon">${icon("pending_actions")}</span></div><div class="kpi-value">${Number(sales.pendingOrders)}</div><div class="kpi-foot"><span>Need your attention</span></div></article><article class="kpi-card"><div class="kpi-top"><span>Low stock items</span><span class="kpi-icon">${icon("inventory_2")}</span></div><div class="kpi-value">${Number(sales.lowStockItems)}</div><div class="kpi-foot"><span class="trend-down">Check inventory</span></div></article></section>
      <div class="dashboard-columns"><section class="admin-card"><div class="card-heading"><div><h3>Revenue overview</h3><p>Sales performance, Philippine time</p></div><div class="period-switch">${["day", "week", "month"].map(item => `<button class="${period === item ? "active" : ""}" data-period="${item}">${item[0].toUpperCase() + item.slice(1)}</button>`).join("")}</div></div><div class="chart-area"><div class="chart-y"><span>${money(maximum)}</span><span>${money(maximum * .75)}</span><span>${money(maximum * .5)}</span><span>${money(maximum * .25)}</span><span>₱0</span></div><div class="chart-plot">${series.map(item => `<div class="chart-bar" style="height:${maximum ? Math.max(2, Number(item.revenue) / maximum * 128) : 0}px" title="${escapeHtml(item.label)}: ${money(item.revenue)}"></div>`).join("")}<div class="chart-labels">${series.map(item => `<span>${escapeHtml(item.label)}</span>`).join("")}</div></div></div><div class="chart-total"><strong>${money(sales.revenue)}</strong><span>${periodLabel} sales</span></div></section><section class="admin-card"><div class="card-heading"><div><h3>Top products</h3><p>Best-selling menu picks</p></div><a class="table-action" href="products.html">View menu</a></div><div class="top-products">${top.length ? top.map((item, index) => {
        const product = products.find(entry => entry.name === item.name);
        return `<div class="top-product"><span class="top-rank">${String(index + 1).padStart(2, "0")}</span><img class="product-thumb" src="${escapeHtml(product ? image(product) : "")}" alt=""><span class="top-product-info"><strong>${escapeHtml(item.name)}</strong><small>${Number(item.quantity)} sold</small></span></div>`;
      }).join("") : `<div class="product-empty">Sales data will appear after completed orders.</div>`}</div></section></div>${orderTable(true)}`;
  }

  function productRows() {
    return products
      .filter(product =>
        (productFilter === "all" || product.category === productFilter) &&
        `${product.name} ${product.category}`.toLowerCase().includes(searchText.toLowerCase())
      )
      .sort((a, b) => sortBy === "stock"
        ? a.stock - b.stock
        : sortBy === "price"
          ? a.price - b.price
          : a.name.localeCompare(b.name));
  }

  function productRow(product) {
    const stockState = product.stock === 0 ? ["Out of stock", "out-of-stock"] : product.stock < 5 ? ["Low stock", "low-stock"] : ["In stock", "active-stock"];
    return `<tr><td><span class="product-title-cell"><img class="product-thumb" src="${escapeHtml(image(product))}" alt=""><span><span class="product-name">${escapeHtml(product.name)}</span><span class="product-category">${escapeHtml(product.category)}</span></span></span></td><td>${money(product.price)}</td><td><span class="stock-number">${Number(product.stock)}</span> <span class="status-badge ${stockState[1]}">${stockState[0]}</span><button class="table-action" data-adjust-stock="${product.id}">Adjust</button></td><td><input class="table-switch" type="checkbox" data-sale="${product.id}" ${product.onSale ? "checked" : ""} aria-label="Toggle ${escapeHtml(product.name)} on sale"></td><td><button class="ellipsis" data-edit="${product.id}" aria-label="Edit ${escapeHtml(product.name)}">✎</button><button class="ellipsis" data-delete="${product.id}" aria-label="Delete ${escapeHtml(product.name)}">⋮</button></td></tr>`;
  }

  function mobileProductCard(product) {
    const stockState = product.stock === 0 ? ["Out of stock", "out-of-stock"] : product.stock < 5 ? ["Low stock", "low-stock"] : ["In stock", "active-stock"];
    return `<article class="mobile-product-card"><img class="product-thumb" src="${escapeHtml(image(product))}" alt=""><div class="mobile-product-info"><strong>${escapeHtml(product.name)}</strong><small>${escapeHtml(product.category)} · ${money(product.price)}</small><span class="status-badge ${stockState[1]}">${Number(product.stock)} · ${stockState[0]}</span></div><div class="mobile-product-actions"><label>On sale<input class="table-switch" type="checkbox" data-sale="${product.id}" ${product.onSale ? "checked" : ""} aria-label="Toggle ${escapeHtml(product.name)} on sale"></label><button class="ellipsis" data-adjust-stock="${product.id}" aria-label="Adjust stock for ${escapeHtml(product.name)}">±</button><button class="ellipsis" data-edit="${product.id}" aria-label="Edit ${escapeHtml(product.name)}">✎</button><button class="ellipsis" data-delete="${product.id}" aria-label="Delete ${escapeHtml(product.name)}">⋮</button></div></article>`;
  }

  function productPage() {
    const matches = productRows();
    const low = products.filter(product => product.stock > 0 && product.stock < 5);
    return `<div class="page-intro"><div><h2>Products & inventory</h2><p>Keep your menu fresh and your stock in check.</p></div><div class="page-actions"><button class="admin-btn" data-manage-categories>Manage categories</button><button class="admin-btn primary" data-add-product>${icon("add")} Add product</button></div></div>${low.length ? `<div class="low-stock-callout">${icon("warning")} &nbsp; ${low.length} ${low.length === 1 ? "item needs" : "items need"} a restock: ${low.map(item => escapeHtml(item.name)).join(", ")}.</div>` : ""}<section class="admin-card"><div class="card-heading"><div><h3>All products <span style="font-weight:400;color:#879087">(${matches.length})</span></h3><p>Update prices, manage availability and track stock</p></div><button class="top-icon" data-refresh aria-label="Refresh">${icon("refresh")}</button></div><div class="table-toolbar"><div class="filter-row"><button class="filter-chip ${productFilter === "all" ? "active" : ""}" data-product-filter="all">All</button>${categories.map(category => `<button class="filter-chip ${productFilter === category.name ? "active" : ""}" data-product-filter="${escapeHtml(category.name)}">${escapeHtml(category.name)}</button>`).join("")}</div><div class="toolbar-end"><select class="select-input" aria-label="Sort products"><option value="name" ${sortBy === "name" ? "selected" : ""}>Sort: Name</option><option value="stock" ${sortBy === "stock" ? "selected" : ""}>Sort: Stock</option><option value="price" ${sortBy === "price" ? "selected" : ""}>Sort: Price</option></select></div></div><div class="table-wrap product-table-wrap"><table class="product-table"><thead><tr><th>PRODUCT</th><th>PRICE</th><th>STOCK</th><th>ON SALE</th><th>ACTIONS</th></tr></thead><tbody>${matches.map(productRow).join("")}</tbody></table></div><div class="mobile-product-cards">${matches.map(mobileProductCard).join("")}</div>${matches.length ? `<div class="table-count">Showing ${matches.length} of ${products.length} products</div>` : `<div class="product-empty">No products match your search.</div>`}</section><button class="fab" data-add-product aria-label="Add product">${icon("add")}</button>`;
  }

  function orderPage() {
    return `<div class="page-intro"><div><h2>Order management</h2><p>Track every order from the first click to the front door.</p></div><span class="intro-date">${icon("calendar_today")} Today, ${escapeHtml(new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric" }).format(new Date()))}</span></div>${orderTable(false)}`;
  }

  function render() {
    frame(page === "dashboard" ? dashboard() : page === "orders" ? orderPage() : productPage());
    bindInteractions();
  }

  async function reloadData() {
    const [productData, orderData, categoryData] = await Promise.all([
      request("/admin/products"),
      request("/admin/orders"),
      request("/admin/categories")
    ]);
    products = productData.products;
    orders = orderData.orders;
    categories = categoryData.categories;
    if (page === "dashboard") {
      sales = await request(`/admin/sales?period=${period}`);
    }
  }

  async function updateOrder(id, status) {
    await request(`/admin/orders/${encodeURIComponent(id)}/status`, {
      method: "PATCH",
      body: { status }
    });
    await reloadData();
    render();
    toast(`Order #${id} updated.`);
  }

  function bindInteractions() {
    root.querySelectorAll("[data-period]").forEach(button => button.onclick = async () => {
      period = button.dataset.period;
      try {
        sales = await request(`/admin/sales?period=${period}`);
        render();
      } catch (error) {
        toast(error.message);
      }
    });
    root.querySelectorAll("[data-order-filter]").forEach(button => button.onclick = () => {
      orderFilter = button.dataset.orderFilter;
      render();
    });
    root.querySelectorAll("[data-product-filter]").forEach(button => button.onclick = () => {
      productFilter = button.dataset.productFilter;
      render();
    });
    root.querySelectorAll("[data-next-status]").forEach(button => button.onclick = async () => {
      try {
        await updateOrder(button.dataset.nextStatus, button.dataset.next);
      } catch (error) {
        toast(error.message);
      }
    });
    root.querySelectorAll("[data-cancel-order]").forEach(button => button.onclick = async () => {
      if (!confirm(`Cancel order #${button.dataset.cancelOrder}?`)) return;
      try {
        await updateOrder(button.dataset.cancelOrder, "cancelled");
      } catch (error) {
        toast(error.message);
      }
    });
    root.querySelectorAll("[data-sale]").forEach(input => input.onchange = async () => {
      try {
        await request(`/admin/products/${input.dataset.sale}/sale`, {
          method: "PATCH",
          body: { onSale: input.checked }
        });
        await reloadData();
        render();
        toast("Product availability updated.");
      } catch (error) {
        input.checked = !input.checked;
        toast(error.message);
      }
    });
    root.querySelectorAll("[data-add-product]").forEach(button => button.onclick = () => showProductDialog());
    root.querySelectorAll("[data-edit]").forEach(button => button.onclick = () => {
      showProductDialog(products.find(item => item.id === Number(button.dataset.edit)));
    });
    root.querySelectorAll("[data-adjust-stock]").forEach(button => button.onclick = () => {
      showStockDialog(products.find(item => item.id === Number(button.dataset.adjustStock)));
    });
    root.querySelectorAll("[data-delete]").forEach(button => button.onclick = async () => {
      const product = products.find(item => item.id === Number(button.dataset.delete));
      if (!product || !confirm(`Remove ${product.name} from the product list?`)) return;
      try {
        await request(`/admin/products/${product.id}`, { method: "DELETE" });
        await reloadData();
        render();
        toast(`${product.name} removed.`);
      } catch (error) {
        toast(error.message);
      }
    });
    const refresh = root.querySelector("[data-refresh]");
    if (refresh) refresh.onclick = async () => {
      try {
        await reloadData();
        render();
        toast("Product list refreshed.");
      } catch (error) {
        toast(error.message);
      }
    };
    const sort = root.querySelector(".toolbar-end select");
    if (sort) sort.onchange = () => {
      sortBy = sort.value;
      render();
    };
    const categoriesButton = root.querySelector("[data-manage-categories]");
    if (categoriesButton) categoriesButton.onclick = showCategoryDialog;
  }

  function showProductDialog(product) {
    const editing = Boolean(product);
    const options = categories.map(category => `<option value="${escapeHtml(category.name)}" ${editing && product.category === category.name ? "selected" : ""}>${escapeHtml(category.name)}</option>`).join("");
    document.getElementById("dialog-root").innerHTML = `<div class="dialog-scrim"><form class="product-dialog" id="product-form"><div class="dialog-head"><h2>${editing ? "Edit product" : "Add a product"}</h2><button class="dialog-close" type="button" aria-label="Close">×</button></div><div class="dialog-body"><label class="wide">Product name<input name="name" required maxlength="200" value="${editing ? escapeHtml(product.name) : ""}" placeholder="e.g. Calamansi cooler"></label><label>Category<select name="category" required>${options}</select></label><label>Price (₱)<input name="price" type="number" min="1" max="10000000" step="0.01" required value="${editing ? product.price : ""}" placeholder="120"></label><label>Stock quantity<input name="stock" type="number" min="0" max="1000000" step="1" required value="${editing ? product.stock : "10"}"></label><label>Product tag<input name="tag" maxlength="40" value="${editing ? escapeHtml(product.tag) : ""}" placeholder="Optional"></label><label class="wide">Description<textarea name="description" maxlength="2000" rows="2">${editing ? escapeHtml(product.description) : ""}</textarea></label><label class="wide">Product image (JPG, PNG, WebP)<input name="imageFile" type="file" accept="image/jpeg,image/png,image/webp">${editing && product.image ? `<small>Current image: ${escapeHtml(product.image)}</small>` : ""}</label><div class="wide form-error" id="product-error" role="alert"></div></div><div class="dialog-footer"><button class="admin-btn cancel-dialog" type="button">Cancel</button><button class="admin-btn primary" type="submit">${editing ? "Save changes" : "Add product"}</button></div></form></div>`;
    const dialog = document.querySelector(".dialog-scrim");
    const close = () => { document.getElementById("dialog-root").innerHTML = ""; };
    dialog.querySelector(".dialog-close").onclick = close;
    dialog.querySelector(".cancel-dialog").onclick = close;
    dialog.onclick = event => { if (event.target === dialog) close(); };
    dialog.querySelector("form").onsubmit = async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      const errorBox = form.querySelector("#product-error");
      errorBox.textContent = "";
      try {
        const body = {
          name: data.get("name"),
          category: data.get("category"),
          price: data.get("price"),
          stock: data.get("stock"),
          description: data.get("description"),
          tag: data.get("tag"),
          image: editing ? product.image : "",
          onSale: editing ? product.onSale : true
        };
        const result = await request(editing ? `/admin/products/${product.id}` : "/admin/products", {
          method: editing ? "PUT" : "POST",
          body
        });
        const file = form.querySelector('input[name="imageFile"]').files[0];
        if (file) {
          const uploadData = new FormData();
          uploadData.append("image", file);
          await request(`/admin/products/${result.product.id}/image`, {
            method: "POST",
            body: uploadData
          });
        }
        close();
        await reloadData();
        render();
        toast(editing ? "Product updated." : "Product added to your menu.");
      } catch (error) {
        errorBox.textContent = error.message;
      }
    };
  }

  function showStockDialog(product) {
    if (!product) return;
    document.getElementById("dialog-root").innerHTML = `<div class="dialog-scrim"><form class="product-dialog" id="stock-form"><div class="dialog-head"><h2>Adjust stock</h2><button class="dialog-close" type="button" aria-label="Close">×</button></div><div class="dialog-body"><p class="wide">Available stock for <strong>${escapeHtml(product.name)}</strong>: ${Number(product.stock)}</p><label class="wide">Adjustment (use a negative number to reduce stock)<input name="adjustment" type="number" min="-1000000" max="1000000" step="1" required placeholder="e.g. 10 or -2"></label><div class="wide form-error" id="stock-error" role="alert"></div></div><div class="dialog-footer"><button class="admin-btn cancel-dialog" type="button">Cancel</button><button class="admin-btn primary" type="submit">Save adjustment</button></div></form></div>`;
    const dialog = document.querySelector(".dialog-scrim");
    const close = () => { document.getElementById("dialog-root").innerHTML = ""; };
    dialog.querySelector(".dialog-close").onclick = close;
    dialog.querySelector(".cancel-dialog").onclick = close;
    dialog.onclick = event => { if (event.target === dialog) close(); };
    dialog.querySelector("form").onsubmit = async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const errorBox = form.querySelector("#stock-error");
      errorBox.textContent = "";
      try {
        await request(`/admin/products/${product.id}/stock`, {
          method: "PATCH",
          body: { adjustment: Number(new FormData(form).get("adjustment")) }
        });
        close();
        await reloadData();
        render();
        toast("Stock adjusted.");
      } catch (error) {
        errorBox.textContent = error.message;
      }
    };
  }

  function showCategoryDialog() {
    const renderRows = () => categories.map(category =>
      `<div class="category-admin-row" data-category-row="${category.id}"><input name="categoryName" maxlength="60" required value="${escapeHtml(category.name)}"><button class="admin-btn" type="button" data-save-category="${category.id}">Save</button><button class="admin-btn" type="button" data-delete-category="${category.id}">Delete</button></div>`
    ).join("");
    document.getElementById("dialog-root").innerHTML = `<div class="dialog-scrim"><section class="product-dialog"><div class="dialog-head"><h2>Manage categories</h2><button class="dialog-close" type="button" aria-label="Close">×</button></div><div class="dialog-body"><form id="category-form" class="wide"><label>New category<input name="name" required maxlength="60" placeholder="e.g. Desserts"></label><button class="admin-btn primary" type="submit">Add category</button></form><div class="wide category-admin-list">${renderRows()}</div><div class="wide form-error" id="category-error" role="alert"></div></div></section></div>`;
    const dialog = document.querySelector(".dialog-scrim");
    const close = () => { document.getElementById("dialog-root").innerHTML = ""; };
    dialog.querySelector(".dialog-close").onclick = close;
    dialog.onclick = event => { if (event.target === dialog) close(); };
    const errorBox = dialog.querySelector("#category-error");
    dialog.querySelector("#category-form").onsubmit = async event => {
      event.preventDefault();
      errorBox.textContent = "";
      try {
        const name = new FormData(event.currentTarget).get("name");
        await request("/admin/categories", { method: "POST", body: { name } });
        await reloadData();
        showCategoryDialog();
        toast("Category added.");
      } catch (error) {
        errorBox.textContent = error.message;
      }
    };
    dialog.querySelectorAll("[data-save-category]").forEach(button => button.onclick = async () => {
      errorBox.textContent = "";
      try {
        const row = button.closest("[data-category-row]");
        const name = row.querySelector("input").value;
        await request(`/admin/categories/${button.dataset.saveCategory}`, {
          method: "PUT",
          body: { name }
        });
        await reloadData();
        showCategoryDialog();
        toast("Category updated.");
      } catch (error) {
        errorBox.textContent = error.message;
      }
    });
    dialog.querySelectorAll("[data-delete-category]").forEach(button => button.onclick = async () => {
      if (!confirm("Delete this category? Products in use must be moved first.")) return;
      errorBox.textContent = "";
      try {
        await request(`/admin/categories/${button.dataset.deleteCategory}`, { method: "DELETE" });
        await reloadData();
        showCategoryDialog();
        toast("Category deleted.");
      } catch (error) {
        errorBox.textContent = error.message;
      }
    });
  }

  async function initialize() {
    try {
      const profile = await request("/auth/me");
      if (profile.user.role !== "admin") {
        sessionStorage.removeItem("goodfood-auth-token");
        sessionStorage.removeItem("goodfood-auth-user");
        window.location.href = "/login.html";
        return;
      }
      adminUser = profile.user;
      sessionStorage.setItem("goodfood-auth-user", JSON.stringify(adminUser));
      await reloadData();
      render();
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        window.location.href = "/login.html";
        return;
      }
      root.innerHTML = `<main class="admin-content"><section class="admin-card"><div class="card-heading"><div><h3>Admin data unavailable</h3><p>${escapeHtml(error.message)}</p></div><button class="admin-btn primary" data-retry>Try again</button></div></section></main>`;
      root.querySelector("[data-retry]").onclick = initialize;
    }
  }

  initialize();
})();
