(function () {
  const tokenKey = "goodfood-auth-token";
  const userKey = "goodfood-auth-user";
  const ordersKey = "goodfood-server-orders";

  function readSessionValue(key, fallback) {
    try {
      const value = sessionStorage.getItem(key);
      return value === null ? fallback : JSON.parse(value);
    } catch (error) {
      console.warn("Could not read the current session:", error);
      return fallback;
    }
  }

  window.GoodfoodData = { categories: ["All"], products: [], deliveryFee: 0 };
  window.GoodfoodAPI = {
    user: () => readSessionValue(userKey, null),
    token: () => sessionStorage.getItem(tokenKey),
    orders: () => readSessionValue(ordersKey, []),
    setSession(token, user) {
      sessionStorage.setItem(tokenKey, token);
      sessionStorage.setItem(userKey, JSON.stringify(user));
    },
    setUser(user) {
      sessionStorage.setItem(userKey, JSON.stringify(user));
    },
    setOrders(orders) {
      sessionStorage.setItem(ordersKey, JSON.stringify(orders));
    },
    clearSession() {
      sessionStorage.removeItem(tokenKey);
      sessionStorage.removeItem(userKey);
      sessionStorage.removeItem(ordersKey);
    },
    async request(path, options = {}) {
      const headers = { Accept: "application/json", ...(options.headers || {}) };
      let body = options.body;
      if (body !== undefined && !(body instanceof FormData)) {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify(body);
      }
      const token = this.token();
      if (token) headers.Authorization = `Bearer ${token}`;

      const response = await fetch(`/api${path}`, {
        ...options,
        headers,
        body
      });
      let result = null;
      if (response.status !== 204) {
        const contentType = response.headers.get("content-type") || "";
        if (contentType.includes("application/json")) {
          result = await response.json();
        } else if (response.ok) {
          throw new Error("The server returned an unexpected response.");
        }
      }
      if (!response.ok) {
        if (response.status === 401) this.clearSession();
        const error = new Error(result && result.error || "The request could not be completed.");
        error.status = response.status;
        throw error;
      }
      return result;
    }
  };
})();
