"use strict";

(() => {
  const OWNER = "ItsErstic";
  const REPO = "ShortGSI";
  const REVISION = "main";
  const API_ROOT = `https://huggingface.co/api/datasets/${OWNER}/${REPO}/tree/${REVISION}`;
  const HF_ROOT = `https://huggingface.co/datasets/${OWNER}/${REPO}`;

  const state = { path: "", entries: [], next: null, requestId: 0, loadingMore: false };
  const el = {
    breadcrumbs: document.getElementById("breadcrumbs"),
    currentPath: document.getElementById("current-path"),
    search: document.getElementById("search"),
    sort: document.getElementById("sort"),
    refresh: document.getElementById("refresh"),
    count: document.getElementById("entry-count"),
    total: document.getElementById("folder-size"),
    list: document.getElementById("file-list"),
    pagination: document.getElementById("pagination"),
    loadMore: document.getElementById("load-more"),
    statusDot: document.getElementById("status-dot"),
    statusText: document.getElementById("status-text")
  };

  function encodePath(path) {
    return path.split("/").filter(Boolean).map(encodeURIComponent).join("/");
  }

  function fileUrl(path) {
    return `${HF_ROOT}/resolve/${REVISION}/${encodePath(path)}?download=true`;
  }

  function previewUrl(path) {
    return `${HF_ROOT}/blob/${REVISION}/${encodePath(path)}`;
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
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString(undefined, {year:"numeric",month:"short",day:"2-digit"});
  }

  function nextPageFromLink(header) {
    if (!header) return null;
    const parts = header.match(/<[^>]+>\s*;\s*rel="?next"?/i);
    return parts ? parts[0].match(/<([^>]+)>/)[1] : null;
  }

  async function getPage(url) {
    const response = await fetch(url, {headers:{Accept:"application/json"},cache:"no-store"});
    if (!response.ok) {
      if (response.status === 404) throw new Error("This folder does not exist in the dataset.");
      if (response.status === 429) throw new Error("Hugging Face is rate-limiting requests. Try again shortly.");
      throw new Error(`Hugging Face returned HTTP ${response.status}.`);
    }
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error("Unexpected response from the Hugging Face dataset API.");
    return {entries:data,next:nextPageFromLink(response.headers.get("Link"))};
  }

  function folderUrl(path) {
    const suffix = encodePath(path);
    return API_ROOT + (suffix ? "/" + suffix : "") + "?recursive=false&expand=false&limit=1000";
  }

  function setStatus(online, label) {
    el.statusDot.classList.toggle("offline", !online);
    el.statusText.textContent = label;
  }

  function makeButton(label, className, handler) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = label;
    button.addEventListener("click", handler);
    return button;
  }

  function renderBreadcrumbs() {
    el.breadcrumbs.replaceChildren();
    el.breadcrumbs.append(makeButton("ShortGSI", "crumb" + (state.path ? "" : " current"), () => navigate("")));
    let current = "";
    const parts = state.path.split("/").filter(Boolean);
    parts.forEach((part, index) => {
      const separator = document.createElement("span");
      separator.className = "crumb-separator";
      separator.textContent = "›";
      el.breadcrumbs.append(separator);
      current = current ? current + "/" + part : part;
      el.breadcrumbs.append(makeButton(part, "crumb" + (index === parts.length - 1 ? " current" : ""), () => navigate(current)));
    });
    el.currentPath.textContent = "/" + (state.path ? state.path + "/" : "");
  }

  function renderState(title, detail, retry) {
    el.list.replaceChildren();
    const box = document.createElement("div");
    box.className = "state-message";
    if (retry) {
      const symbol = document.createElement("div");
      symbol.className = "state-icon";
      symbol.textContent = "!";
      box.append(symbol);
    } else {
      const spinner = document.createElement("span");
      spinner.className = "spinner";
      box.append(spinner);
    }
    const heading = document.createElement("strong");
    heading.textContent = title;
    const message = document.createElement("div");
    message.textContent = detail;
    box.append(heading, message);
    if (retry) box.append(makeButton("Try again", "state-button", retry));
    el.list.append(box);
  }

  function sortEntries(entries) {
    const mode = el.sort.value;
    return entries.slice().sort((a,b) => {
      const dirA = isFolder(a), dirB = isFolder(b);
      if (dirA !== dirB) return dirA ? -1 : 1;
      if (mode === "size-desc") return (Number(b.size)||0) - (Number(a.size)||0) || entryName(a).localeCompare(entryName(b));
      if (mode === "date-desc") return new Date(b.lastCommit?.date || b.mtime || 0) - new Date(a.lastCommit?.date || a.mtime || 0);
      const result = entryName(a).localeCompare(entryName(b),undefined,{numeric:true,sensitivity:"base"});
      return mode === "name-desc" ? -result : result;
    });
  }

  function iconFor(entry) {
    if (isFolder(entry)) return {symbol:"▰",className:"folder"};
    const ext = extension(entryName(entry));
    if (["img","bin","dat","sparse"].includes(ext)) return {symbol:"▧",className:"image"};
    if (["zip","gz","xz","tar","tgz","txz","7z","rar"].includes(ext)) return {symbol:"▤",className:""};
    if (["md","txt","json","yml","yaml"].includes(ext)) return {symbol:"≡",className:""};
    return {symbol:"▤",className:""};
  }

  function makeRow(entry) {
    const folder = isFolder(entry);
    const name = entryName(entry);
    const path = entry.path || (state.path ? state.path + "/" + name : name);
    const row = document.createElement("div");
    row.className = "file-row";

    const nameCell = document.createElement("div");
    nameCell.className = "name-cell";
    const iconInfo = iconFor(entry);
    const icon = document.createElement("span");
    icon.className = "file-icon" + (iconInfo.className ? " " + iconInfo.className : "");
    icon.textContent = iconInfo.symbol;

    const copy = document.createElement("div");
    copy.className = "file-copy";
    const title = document.createElement("a");
    title.className = "file-name";
    title.textContent = name;

    if (folder) {
      title.href = "?path=" + encodeURIComponent(path);
      title.addEventListener("click", event => {event.preventDefault();navigate(path);});
    } else {
      title.href = previewUrl(path);
      title.target = "_blank";
      title.rel = "noopener noreferrer";
      title.title = "Open file on Hugging Face";
    }

    const sub = document.createElement("div");
    sub.className = "file-sub";
    sub.textContent = folder ? "Open folder" : path;
    copy.append(title, sub);
    nameCell.append(icon, copy);

    const size = document.createElement("span");
    size.className = "file-size";
    size.textContent = folder ? "—" : formatSize(entry.size);

    const date = document.createElement("span");
    date.className = "file-date";
    date.textContent = formatDate(entry.lastCommit?.date || entry.mtime || entry.uploadedAt);

    const type = document.createElement("span");
    type.className = "file-type";
    type.textContent = folder ? "Folder" : (extension(name) || "File");

    const action = folder ? document.createElement("span") : document.createElement("a");
    if (!folder) {
      action.className = "download-link";
      action.textContent = "Download";
      action.href = fileUrl(path);
    }

    row.append(nameCell, size, date, type, action);
    return row;
  }

  function renderEntries() {
    const query = el.search.value.trim().toLocaleLowerCase();
    const visible = sortEntries(state.entries.filter(entry => entryName(entry).toLocaleLowerCase().includes(query)));
    el.list.replaceChildren();

    if (!visible.length) {
      const box = document.createElement("div");
      box.className = "state-message";
      const symbol = document.createElement("div");
      symbol.className = "state-icon";
      symbol.textContent = query ? "⌕" : "∅";
      const heading = document.createElement("strong");
      heading.textContent = query ? "No matching entries" : "This folder is empty";
      const detail = document.createElement("div");
      detail.textContent = query ? "Try another name." : "There are no files or folders here yet.";
      box.append(symbol, heading, detail);
      el.list.append(box);
    } else {
      visible.forEach(entry => el.list.append(makeRow(entry)));
    }

    const folders = state.entries.filter(isFolder).length;
    const files = state.entries.length - folders;
    const bytes = state.entries.reduce((sum,entry) => sum + (isFolder(entry) ? 0 : Number(entry.size || 0)), 0);
    el.count.textContent = `${visible.length} shown · ${folders} folders · ${files} files`;
    el.total.textContent = files ? "Listed files: " + formatSize(bytes) : "";
  }

  async function loadFolder(path, pushHistory) {
    const requestId = ++state.requestId;
    state.path = path || "";
    state.entries = [];
    state.next = null;
    el.search.value = "";
    renderBreadcrumbs();
    el.pagination.hidden = true;
    el.count.textContent = "Loading entries…";
    el.total.textContent = "";
    renderState("Loading folder", "Fetching the current listing from Hugging Face…");
    setStatus(false, "Loading");

    if (pushHistory) {
      const url = state.path ? "?path=" + encodeURIComponent(state.path) : location.pathname;
      history.pushState({path:state.path},"",url);
    }

    try {
      const result = await getPage(folderUrl(state.path));
      if (requestId !== state.requestId) return;
      state.entries = result.entries;
      state.next = result.next;
      renderEntries();
      el.pagination.hidden = !state.next;
      setStatus(true, "Connected to Hugging Face");
    } catch (error) {
      if (requestId !== state.requestId) return;
      renderState("Could not load this folder", error.message || "An unexpected error occurred.", () => loadFolder(state.path,false));
      el.count.textContent = "Folder unavailable";
      setStatus(false, "Connection error");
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
      setStatus(false, error.message || "Could not load more entries");
    } finally {
      state.loadingMore = false;
      el.loadMore.disabled = false;
      el.loadMore.textContent = "Load more entries";
    }
  }

  function navigate(path) { loadFolder(path,true); }

  el.search.addEventListener("input", renderEntries);
  el.sort.addEventListener("change", renderEntries);
  el.refresh.addEventListener("click", () => loadFolder(state.path,false));
  el.loadMore.addEventListener("click", loadMore);
  window.addEventListener("popstate", event => {
    const path = event.state && typeof event.state.path === "string"
      ? event.state.path
      : new URLSearchParams(location.search).get("path") || "";
    loadFolder(path,false);
  });

  loadFolder(new URLSearchParams(location.search).get("path") || "",false);
})();
