"use strict";

(() => {
  const OWNER = "ItsErstic";
  const REPO = "ShortGSI";
  const REVISION = "main";
  const API_ROOT = "https://huggingface.co/api/datasets/" + OWNER + "/" + REPO + "/tree/" + REVISION;
  const HF_ROOT = "https://huggingface.co/datasets/" + OWNER + "/" + REPO;

  const state = {
    path: "",
    entries: [],
    next: null,
    requestId: 0,
    loadingMore: false,
    sort: "name",
    direction: 1,
    mode: "details",
    expanded: new Set([""]),
    treeRoot: {name:"ShortGSI", path:"", children:[], loaded:false}
  };

  const el = {
    workspace: document.getElementById("workspace"),
    sidebar: document.getElementById("sidebar"),
    tree: document.getElementById("tree"),
    breadcrumbs: document.getElementById("breadcrumbs"),
    currentLocation: document.getElementById("current-location"),
    search: document.getElementById("search"),
    searchToggle: document.getElementById("search-toggle"),
    sidebarToggle: document.getElementById("sidebar-toggle"),
    refresh: document.getElementById("refresh"),
    count: document.getElementById("entry-count"),
    status: document.getElementById("status-text"),
    list: document.getElementById("file-list"),
    main: document.querySelector(".main-panel"),
    pagination: document.getElementById("pagination"),
    loadMore: document.getElementById("load-more"),
    tableHead: document.getElementById("table-head")
  };

  function encodePath(path) {
    return path.split("/").filter(Boolean).map(encodeURIComponent).join("/");
  }

  function fileUrl(path) {
    return HF_ROOT + "/resolve/" + REVISION + "/" + encodePath(path) + "?download=true";
  }

  function entryName(entry) {
    const value = entry.path || entry.name || "";
    return value.split("/").filter(Boolean).pop() || value;
  }

  function isFolder(entry) {
    return ["directory", "folder", "dir", "tree"].includes(String(entry.type || "").toLowerCase());
  }

  function extension(name) {
    const dot = name.lastIndexOf(".");
    return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  }

  function formatSize(value) {
    const bytes = Number(value);
    if (!Number.isFinite(bytes) || bytes < 0) return "—";
    if (bytes < 1024) return bytes + " B";
    const units = ["KB", "MB", "GB", "TB"];
    let size = bytes / 1024, index = 0;
    while (size >= 1024 && index < units.length - 1) { size /= 1024; index += 1; }
    return size.toFixed(size >= 100 ? 0 : size >= 10 ? 1 : 2) + " " + units[index];
  }

  function formatDate(value) {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    const pad = number => String(number).padStart(2, "0");
    return date.getFullYear() + "-" + pad(date.getMonth()+1) + "-" + pad(date.getDate()) + " " + pad(date.getHours()) + ":" + pad(date.getMinutes());
  }

  function dateValue(entry) {
    return entry.lastCommit?.date || entry.last_commit?.date || entry.mtime || entry.uploadedAt || "";
  }

  function nextPageFromLink(header) {
    if (!header) return null;
    const match = header.match(/<([^>]+)>\s*;\s*rel="?next"?/i);
    return match ? match[1] : null;
  }

  async function getPage(url) {
    const response = await fetch(url, {headers:{Accept:"application/json"}, cache:"no-store"});
    if (!response.ok) {
      if (response.status === 404) throw new Error("This directory does not exist.");
      if (response.status === 429) throw new Error("Hugging Face is rate-limiting requests. Try again shortly.");
      throw new Error("Hugging Face returned HTTP " + response.status + ".");
    }
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error("Unexpected response from the file index.");
    return {entries:data, next:nextPageFromLink(response.headers.get("Link"))};
  }

  function folderUrl(path) {
    const suffix = encodePath(path);
    return API_ROOT + (suffix ? "/" + suffix : "") + "?recursive=false&expand=false&limit=1000";
  }

  function makeSvg(kind) {
    const span = document.createElement("span");
    span.className = "entry-icon " + kind;
    if (kind === "folder") {
      span.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 5.2c0-1 .8-1.7 1.8-1.7h5l2 2h9.4c1 0 1.8.8 1.8 1.8v10.9c0 1-.8 1.8-1.8 1.8H3.8c-1 0-1.8-.8-1.8-1.8V5.2z"/></svg>';
    } else if (kind === "parent") {
      span.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m0 0 6-6m-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    } else {
      span.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 2.8h9l5 5v13.4H5zM14 2.8v5h5M8 12h8M8 15.5h8M8 19h5" /></svg>';
    }
    return span;
  }

  function makeTreeIcon() {
    const span = document.createElement("span");
    span.className = "tree-icon";
    span.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 5.2c0-1 .8-1.7 1.8-1.7h5l2 2h9.4c1 0 1.8.8 1.8 1.8v10.9c0 1-.8 1.8-1.8 1.8H3.8c-1 0-1.8-.8-1.8-1.8V5.2z"/></svg>';
    return span;
  }

  function treeNodeForPath(path, name) {
    return {name:name, path:path, children:[], loaded:false};
  }

  async function ensureTreeChildren(node) {
    if (node.loaded) return;
    try {
      const result = await getPage(folderUrl(node.path));
      node.children = result.entries.filter(isFolder).map(entry => {
        const name = entryName(entry);
        const path = entry.path || (node.path ? node.path + "/" + name : name);
        return treeNodeForPath(path, name);
      });
      node.loaded = true;
    } catch (error) {
      node.children = [];
      node.loaded = true;
    }
  }

  async function ensureTreePath(path) {
    let node = state.treeRoot;
    await ensureTreeChildren(node);
    const parts = path.split("/").filter(Boolean);
    for (const part of parts) {
      state.expanded.add(node.path);
      let child = node.children.find(item => item.name === part);
      if (!child) {
        const childPath = node.path ? node.path + "/" + part : part;
        child = treeNodeForPath(childPath, part);
        node.children.push(child);
      }
      node = child;
      await ensureTreeChildren(node);
    }
    state.expanded.add(node.path);
    renderTree();
  }

  function makeTreeNode(node, depth) {
    const wrapper = document.createElement("div");
    wrapper.className = "tree-node";
    const row = document.createElement("div");
    row.className = "tree-row" + (node.path === state.path ? " active" : "");
    row.style.paddingLeft = (depth * 2) + "px";

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "tree-toggle";
    toggle.textContent = state.expanded.has(node.path) ? "⌄" : "›";
    toggle.setAttribute("aria-label", state.expanded.has(node.path) ? "Collapse folder" : "Expand folder");
    toggle.addEventListener("click", async () => {
      if (state.expanded.has(node.path)) {
        state.expanded.delete(node.path);
      } else {
        await ensureTreeChildren(node);
        state.expanded.add(node.path);
      }
      renderTree();
    });

    const label = document.createElement("a");
    label.className = "tree-label";
    label.href = node.path ? "?path=" + encodeURIComponent(node.path) : location.pathname;
    label.textContent = node.name;
    label.addEventListener("click", event => {
      event.preventDefault();
      navigate(node.path);
    });

    row.append(toggle, makeTreeIcon(), label);
    wrapper.append(row);
    if (state.expanded.has(node.path) && node.children.length) {
      const children = document.createElement("div");
      children.className = "tree-children";
      node.children.forEach(child => children.append(makeTreeNode(child, depth + 1)));
      wrapper.append(children);
    }
    return wrapper;
  }

  function renderTree() {
    el.tree.replaceChildren(makeTreeNode(state.treeRoot, 0));
  }

  function makeCrumb(label, path, current) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "crumb" + (current ? " current" : "");
    button.textContent = label;
    if (!current) button.addEventListener("click", () => navigate(path));
    return button;
  }

  function renderBreadcrumbs() {
    el.breadcrumbs.replaceChildren();
    const parts = state.path.split("/").filter(Boolean);
    el.breadcrumbs.append(makeCrumb("ShortGSI", "", parts.length === 0));
    let current = "";
    parts.forEach((part, index) => {
      const separator = document.createElement("span");
      separator.className = "crumb-separator";
      separator.textContent = "›";
      current = current ? current + "/" + part : part;
      el.breadcrumbs.append(separator, makeCrumb(part, current, index === parts.length - 1));
    });
    el.currentLocation.textContent = "/" + (state.path ? state.path + "/" : "");
  }

  function renderMessage(title, detail, retry) {
    el.list.replaceChildren();
    const box = document.createElement("div");
    box.className = retry ? "error-state" : "loading-state";
    const heading = document.createElement("strong");
    heading.textContent = title;
    const description = document.createElement("div");
    description.textContent = detail;
    box.append(heading, description);
    if (retry) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "retry-button";
      button.textContent = "Try again";
      button.addEventListener("click", retry);
      box.append(button);
    }
    el.list.append(box);
  }

  function sortEntries(entries) {
    return entries.slice().sort((a,b) => {
      const dirA = isFolder(a), dirB = isFolder(b);
      if (dirA !== dirB) return dirA ? -1 : 1;
      let result = 0;
      if (state.sort === "size") result = (Number(a.size)||0) - (Number(b.size)||0);
      else if (state.sort === "date") result = new Date(dateValue(a) || 0) - new Date(dateValue(b) || 0);
      else result = entryName(a).localeCompare(entryName(b), undefined, {numeric:true, sensitivity:"base"});
      return result * state.direction;
    });
  }

  function makeRow(entry, parentRow) {
    const folder = parentRow || isFolder(entry);
    const name = parentRow ? "Parent Directory" : entryName(entry);
    const path = parentRow ? state.path.split("/").slice(0,-1).join("/") : (entry.path || (state.path ? state.path + "/" + name : name));
    const row = document.createElement("div");
    row.className = "file-row";
    const nameCell = document.createElement("div");
    nameCell.className = "name-cell";
    nameCell.append(makeSvg(parentRow ? "parent" : folder ? "folder" : "file"));

    const link = document.createElement("a");
    link.className = "entry-name";
    link.textContent = name;
    link.href = folder ? (path ? "?path=" + encodeURIComponent(path) : location.pathname) : fileUrl(path);
    if (folder) {
      link.addEventListener("click", event => {
        event.preventDefault();
        navigate(path);
      });
    } else {
      link.title = "Download " + name;
    }
    nameCell.append(link);

    const date = document.createElement("span");
    date.className = "entry-date";
    date.textContent = parentRow || folder ? "—" : formatDate(dateValue(entry));

    const size = document.createElement("span");
    size.className = "entry-size";
    size.textContent = parentRow || folder ? "—" : formatSize(entry.size);
    row.append(nameCell, date, size);
    return row;
  }

  function updateSortMarks() {
    el.tableHead.querySelectorAll("[data-sort]").forEach(button => {
      const mark = button.querySelector(".sort-mark");
      mark.textContent = button.dataset.sort === state.sort ? (state.direction === 1 ? "⌄" : "⌃") : "";
    });
  }

  function renderEntries() {
    const query = el.search.value.trim().toLocaleLowerCase();
    const visible = sortEntries(state.entries.filter(entry => entryName(entry).toLocaleLowerCase().includes(query)));
    el.list.replaceChildren();

    if (state.path) {
      const parent = makeRow({}, true);
      el.list.append(parent);
    }
    if (!visible.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = query ? "No matching files or folders." : "This directory is empty.";
      el.list.append(empty);
    } else {
      visible.forEach(entry => el.list.append(makeRow(entry, false)));
    }

    const folders = state.entries.filter(isFolder).length;
    const files = state.entries.length - folders;
    el.count.textContent = folders + " directories, " + files + " files";
    updateSortMarks();
  }

  async function loadFolder(path, pushHistory) {
    const requestId = ++state.requestId;
    state.path = path || "";
    state.entries = [];
    state.next = null;
    el.search.value = "";
    renderBreadcrumbs();
    el.pagination.hidden = true;
    el.count.textContent = "Loading…";
    el.status.textContent = "Loading";
    renderMessage("Loading directory…", "");
    if (pushHistory) {
      const url = state.path ? "?path=" + encodeURIComponent(state.path) : location.pathname;
      history.pushState({path:state.path}, "", url);
    }

    const treePromise = ensureTreePath(state.path);
    try {
      const result = await getPage(folderUrl(state.path));
      if (requestId !== state.requestId) return;
      state.entries = result.entries;
      state.next = result.next;
      renderEntries();
      el.pagination.hidden = !state.next;
      el.status.textContent = "Ready";
      await treePromise;
    } catch (error) {
      if (requestId !== state.requestId) return;
      renderMessage("Could not load directory", error.message || "An unexpected error occurred.", () => loadFolder(state.path, false));
      el.count.textContent = "Directory unavailable";
      el.status.textContent = "Error";
      await treePromise;
    }
  }

  async function loadMore() {
    if (!state.next || state.loadingMore) return;
    state.loadingMore = true;
    el.loadMore.disabled = true;
    el.loadMore.textContent = "Loading…";
    try {
      const result = await getPage(state.next);
      state.entries.push(...result.entries);
      state.next = result.next;
      renderEntries();
      el.pagination.hidden = !state.next;
    } catch (error) {
      el.status.textContent = error.message || "Could not load more entries";
    } finally {
      state.loadingMore = false;
      el.loadMore.disabled = false;
      el.loadMore.textContent = "Load more";
    }
  }

  function navigate(path) {
    loadFolder(path, true);
  }

  el.searchToggle.addEventListener("click", () => {
    el.search.hidden = !el.search.hidden;
    if (!el.search.hidden) {
      el.search.focus();
      el.search.select();
    } else {
      el.search.value = "";
      renderEntries();
    }
  });
  el.search.addEventListener("input", renderEntries);
  el.sidebarToggle.addEventListener("click", () => {
    el.workspace.classList.toggle("sidebar-hidden");
  });
  el.refresh.addEventListener("click", () => {
    state.treeRoot.loaded = false;
    loadFolder(state.path, false);
  });
  el.loadMore.addEventListener("click", loadMore);
  el.tableHead.querySelectorAll("[data-sort]").forEach(button => {
    button.addEventListener("click", () => {
      if (state.sort === button.dataset.sort) state.direction *= -1;
      else { state.sort = button.dataset.sort; state.direction = 1; }
      renderEntries();
    });
  });
  document.querySelectorAll("[data-mode]").forEach(button => {
    button.addEventListener("click", () => {
      state.mode = button.dataset.mode;
      el.main.dataset.mode = state.mode;
      document.querySelectorAll("[data-mode]").forEach(item => item.classList.toggle("active", item === button));
    });
  });
  window.addEventListener("popstate", event => {
    const path = event.state && typeof event.state.path === "string"
      ? event.state.path
      : new URLSearchParams(location.search).get("path") || "";
    loadFolder(path, false);
  });

  loadFolder(new URLSearchParams(location.search).get("path") || "", false);
})();
