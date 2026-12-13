(function () {
  const read = (key, fallback) => {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value === null ? fallback : value;
    } catch (error) {
      console.warn("Could not read saved shop data:", error);
      return fallback;
    }
  };
  const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));

  window.Shop = {
    cart: () => read("goodfood-cart", {}),
    favorites: () => read("goodfood-favorites", []),
    orders: () => GoodfoodAPI.orders(),
    user: () => GoodfoodAPI.user(),
    saveCart(cart) { write("goodfood-cart", cart); },
    saveFavorites(favorites) { write("goodfood-favorites", favorites); },
    saveOrders(orders) { GoodfoodAPI.setOrders(orders); },
    add(id, amount) {
      const product = GoodfoodData.products.find(item => item.id === Number(id));
      if (!product || product.stock < 1) return false;
      const cart = this.cart();
      const next = (cart[id] || 0) + (amount || 1);
      if (next > product.stock) return false;
      cart[id] = next;
      this.saveCart(cart);
      return true;
    },
    setQuantity(id, amount) {
      const product = GoodfoodData.products.find(item => item.id === Number(id));
      const cart = this.cart();
      if (!product || amount < 0 || amount > product.stock) return false;
      if (amount === 0) delete cart[id];
      else cart[id] = amount;
      this.saveCart(cart);
      return true;
    },
    remove(id) {
      const cart = this.cart();
      delete cart[id];
      this.saveCart(cart);
    },
    toggleFavorite(id) {
      const favorites = this.favorites();
      const index = favorites.indexOf(Number(id));
      if (index < 0) favorites.push(Number(id));
      else favorites.splice(index, 1);
      this.saveFavorites(favorites);
      return index < 0;
    },
    cartItems() {
      return Object.entries(this.cart()).map(([id, quantity]) => ({
        product: GoodfoodData.products.find(item => item.id === Number(id)),
        quantity: Number(quantity)
      })).filter(item => item.product);
    },
    count() {
      return this.cartItems().reduce((sum, item) => sum + item.quantity, 0);
    },
    total() {
      return this.cartItems().reduce((sum, item) => sum + item.product.price * item.quantity, 0);
    },
    money(amount) {
      return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 2 }).format(amount);
    }
  };
})();
