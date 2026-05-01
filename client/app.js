const gridViewport = document.getElementById("gridViewport");
const gridSpacer = document.getElementById("gridSpacer");
const gridLayer = document.getElementById("gridLayer");
const socketStatus = document.getElementById("socketStatus");
const socketDot = document.getElementById("socketDot");
const checkedCountEl = document.getElementById("checkedCount");
const visibleCountEl = document.getElementById("visibleCount");
const authStateEl = document.getElementById("authState");
const gridHelpEl = document.getElementById("gridHelp");
const sessionBoxEl = document.getElementById("sessionBox");
const loginButton = document.getElementById("loginButton");
const logoutButton = document.getElementById("logoutButton");

const state = {
  totalCheckboxes: 1000000,
  gridColumns: 1000,
  gridRows: 1000,
  cellSize: 18,
  authenticated: false,
  user: null,
  checkedCount: 0,
  ws: null,
  viewport: {
    rowStart: 0,
    rowEnd: 0,
    colStart: 0,
    colEnd: 0,
  },
  visibleCells: new Map(),
  pendingRender: 0,
  pendingFetch: null,
};

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function setSocketState(connected, label) {
  socketStatus.textContent = label;
  socketDot.classList.toggle("connected", connected);
  socketDot.classList.toggle("offline", !connected);
}

function renderSession(user) {
  if (!user) {
    authStateEl.textContent = "Read only";
    loginButton.hidden = false;
    logoutButton.hidden = true;
    sessionBoxEl.innerHTML =
      "<p>You are browsing anonymously. Log in to toggle checkboxes.</p>";
    return;
  }

  authStateEl.textContent = "Logged in";
  loginButton.hidden = true;
  logoutButton.hidden = false;
  sessionBoxEl.innerHTML = `
    <div class="session-user">
      <img src="${escapeHtml(user.avatarUrl || "https://www.gravatar.com/avatar/?d=identicon")}" alt="${escapeHtml(user.name)}">
      <div>
        <strong>${escapeHtml(user.name)}</strong>
        <span>${escapeHtml(user.email || "No email provided")}</span>
      </div>
    </div>
  `;
}

function updateMetrics() {
  checkedCountEl.textContent = Number(state.checkedCount).toLocaleString();
  visibleCountEl.textContent = Number(state.visibleCells.size).toLocaleString();
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function computeViewport() {
  const scrollTop = gridViewport.scrollTop;
  const scrollLeft = gridViewport.scrollLeft;
  const rowsVisible = Math.ceil(gridViewport.clientHeight / state.cellSize) + 3;
  const colsVisible = Math.ceil(gridViewport.clientWidth / state.cellSize) + 3;

  const rowStart = clamp(
    Math.floor(scrollTop / state.cellSize) - 1,
    0,
    state.gridRows - 1,
  );
  const colStart = clamp(
    Math.floor(scrollLeft / state.cellSize) - 1,
    0,
    state.gridColumns - 1,
  );
  const rowEnd = clamp(rowStart + rowsVisible, rowStart, state.gridRows - 1);
  const colEnd = clamp(colStart + colsVisible, colStart, state.gridColumns - 1);

  return { rowStart, rowEnd, colStart, colEnd };
}

function rectEquals(left, right) {
  return (
    left.rowStart === right.rowStart &&
    left.rowEnd === right.rowEnd &&
    left.colStart === right.colStart &&
    left.colEnd === right.colEnd
  );
}

function scheduleRender() {
  if (state.pendingRender) {
    cancelAnimationFrame(state.pendingRender);
  }

  state.pendingRender = requestAnimationFrame(() => {
    state.pendingRender = 0;
    renderViewport();
  });
}

async function fetchWindow(rect) {
  if (state.pendingFetch) {
    state.pendingFetch.abort();
  }

  const abortController = new AbortController();
  state.pendingFetch = abortController;

  const params = new URLSearchParams({
    rowStart: String(rect.rowStart),
    rowEnd: String(rect.rowEnd),
    colStart: String(rect.colStart),
    colEnd: String(rect.colEnd),
  });

  try {
    const response = await fetch(`/api/window?${params.toString()}`, {
      credentials: "include",
      signal: abortController.signal,
    });

    if (!response.ok) {
      throw new Error(`Window fetch failed with ${response.status}`);
    }

    return response.json();
  } finally {
    if (state.pendingFetch === abortController) {
      state.pendingFetch = null;
    }
  }
}

function buildCell(index, checked) {
  const label = document.createElement("label");
  label.className = "cell";

  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = checked;
  input.dataset.index = String(index);
  input.disabled = !state.authenticated;

  input.addEventListener("change", () => {
    if (
      !state.authenticated ||
      !state.ws ||
      state.ws.readyState !== WebSocket.OPEN
    ) {
      input.checked = !input.checked;
      return;
    }

    const desired = input.checked;
    state.visibleCells.set(index, desired);
    sendSocketMessage({ type: "checkbox:toggle", index, desired });
    updateMetrics();
  });

  label.appendChild(input);
  return label;
}

function applyWindowData(windowData, rect) {
  state.checkedCount = windowData.checkedCount;
  state.visibleCells.clear();

  const gridWindow = document.createElement("div");
  gridWindow.className = "grid-window";
  gridWindow.style.left = `${rect.colStart * state.cellSize}px`;
  gridWindow.style.top = `${rect.rowStart * state.cellSize}px`;
  gridWindow.style.width = `${(rect.colEnd - rect.colStart + 1) * state.cellSize}px`;
  gridWindow.style.height = `${(rect.rowEnd - rect.rowStart + 1) * state.cellSize}px`;
  gridWindow.style.gridTemplateColumns = `repeat(${rect.colEnd - rect.colStart + 1}, ${state.cellSize}px)`;
  gridWindow.style.gridTemplateRows = `repeat(${rect.rowEnd - rect.rowStart + 1}, ${state.cellSize}px)`;

  for (let row = rect.rowStart; row <= rect.rowEnd; row += 1) {
    for (let col = rect.colStart; col <= rect.colEnd; col += 1) {
      const index = row * state.gridColumns + col;
      const checked = Boolean(
        windowData.cells[row - rect.rowStart][col - rect.colStart],
      );
      state.visibleCells.set(index, checked);
      gridWindow.appendChild(buildCell(index, checked));
    }
  }

  gridLayer.replaceChildren(gridWindow);
  updateMetrics();
  gridHelpEl.textContent = `${rect.rowStart + 1}-${rect.rowEnd + 1} rows and ${rect.colStart + 1}-${rect.colEnd + 1} columns`;
}

async function renderViewport() {
  const rect = computeViewport();
  if (rectEquals(rect, state.viewport) && state.visibleCells.size > 0) {
    return;
  }

  state.viewport = rect;
  document.documentElement.style.setProperty(
    "--grid-width",
    String(state.gridColumns),
  );
  document.documentElement.style.setProperty(
    "--grid-height",
    String(state.gridRows),
  );
  document.documentElement.style.setProperty(
    "--cell-size",
    `${state.cellSize}px`,
  );
  gridSpacer.style.setProperty("--grid-width", String(state.gridColumns));
  gridSpacer.style.setProperty("--grid-height", String(state.gridRows));

  try {
    const windowData = await fetchWindow(rect);
    applyWindowData(windowData, rect);
  } catch (error) {
    if (error.name === "AbortError") {
      return;
    }

    gridHelpEl.textContent = "Failed to load current window";
    console.error(error);
  }
}

function sendSocketMessage(message) {
  if (!state.ws || state.ws.readyState !== WebSocket.OPEN) {
    return;
  }

  state.ws.send(JSON.stringify(message));
}

function handleSocketMessage(event) {
  let payload;
  try {
    payload = JSON.parse(event.data);
  } catch (error) {
    console.error("Bad socket payload", error);
    return;
  }

  if (payload.type === "session:ready") {
    state.authenticated = Boolean(payload.user);
    state.user = payload.user;
    renderSession(payload.user);
    updateMetrics();
    return;
  }

  if (payload.type === "checkbox:update" || payload.type === "checkbox:ack") {
    state.checkedCount = payload.checkedCount;
    const input = gridLayer.querySelector(
      `input[data-index="${payload.index}"]`,
    );
    if (input) {
      input.checked = Boolean(payload.value);
    }
    if (state.visibleCells.has(payload.index)) {
      state.visibleCells.set(payload.index, Boolean(payload.value));
    }
    updateMetrics();
    return;
  }

  if (payload.type === "rate_limited") {
    gridHelpEl.textContent = `Slow down: retry in ${Math.ceil(payload.retryAfterMs / 1000)}s`;
    return;
  }

  if (payload.type === "auth_required") {
    gridHelpEl.textContent = "Login required to toggle checkboxes";
  }
}

async function loadBootstrap() {
  const [configResponse, meResponse] = await Promise.all([
    fetch("/api/config", { credentials: "include" }),
    fetch("/api/me", { credentials: "include" }),
  ]);

  const config = await configResponse.json();
  const me = await meResponse.json();

  state.totalCheckboxes = config.totalCheckboxes;
  state.gridColumns = config.gridColumns;
  state.gridRows = config.gridRows;
  state.cellSize = config.cellSize;
  state.checkedCount = 0;
  state.authenticated = Boolean(me.user);
  state.user = me.user;

  gridHelpEl.textContent = "Ready";
  renderSession(state.user);
  setSocketState(false, "Connecting");

  const socketProtocol = location.protocol === "https:" ? "wss:" : "ws:";
  const socketUrl = `${socketProtocol}//${location.host}/ws`;
  state.ws = new WebSocket(socketUrl);

  state.ws.addEventListener("open", () => {
    setSocketState(true, "Live");
  });

  state.ws.addEventListener("close", () => {
    setSocketState(false, "Offline");
  });

  state.ws.addEventListener("message", handleSocketMessage);
  state.ws.addEventListener("error", () => {
    setSocketState(false, "Socket error");
  });

  gridViewport.addEventListener("scroll", scheduleRender, { passive: true });
  window.addEventListener("resize", scheduleRender);

  logoutButton.addEventListener("click", async () => {
    await fetch("/auth/logout", { method: "POST", credentials: "include" });
    window.location.reload();
  });

  scheduleRender();
}

loadBootstrap().catch((error) => {
  gridHelpEl.textContent = "Bootstrap failed";
  console.error(error);
  setSocketState(false, "Bootstrap failed");
});
