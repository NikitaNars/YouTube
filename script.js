let db;
let currentUser = null;

// Инициализация базы данных
const request = indexedDB.open("videoHostingDB", 1);

request.onupgradeneeded = function(e) {
  db = e.target.result;
  if (!db.objectStoreNames.contains("users")) {
    db.createObjectStore("users", { keyPath: "login" });
  }
  if (!db.objectStoreNames.contains("videos")) {
    db.createObjectStore("videos", { keyPath: "id" });
  }
};

request.onsuccess = function(e) {
  db = e.target.result;
  createAdmin();
  loadVideos();
};

function createAdmin() {
  const tx = db.transaction("users", "readwrite");
  const store = tx.objectStore("users");
  store.get("admin").onsuccess = function(e) {
    if (!e.target.result) {
      store.add({ login: "admin", password: "admin", role: "ADMIN" });
    }
  };
}

// Авторизация
function loginUser() {
  const login = document.getElementById("login").value;
  const password = document.getElementById("password").value;

  const tx = db.transaction("users", "readonly");
  const store = tx.objectStore("users");

  store.get(login).onsuccess = function(e) {
    const user = e.target.result;
    if (!user || user.password !== password) {
      alert("Неверный логин или пароль");
      return;
    }

    currentUser = user;
    document.getElementById("authBox").classList.add("hidden");
    document.getElementById("uploadBox").classList.remove("hidden");
    
    if (user.role === "ADMIN") {
      document.getElementById("adminPanel").classList.remove("hidden");
    }

    document.getElementById("userPanel").innerHTML = `
      <span>👤 ${user.login} (${user.role})</span>
      <button class="secondary" onclick="location.reload()" style="margin-left:15px; padding: 8px 15px;">Выход</button>
    `;
    loadVideos();
  };
}

function register() {
  const login = document.getElementById("login").value;
  const password = document.getElementById("password").value;
  if (!login || !password) return alert("Заполните поля");

  const tx = db.transaction("users", "readwrite");
  const store = tx.objectStore("users");
  store.get(login).onsuccess = function(e) {
    if (e.target.result) return alert("Логин занят");
    store.add({ login, password, role: "USER" });
    alert("Успешно! Теперь войдите.");
  };
}

// Работа с видео
function uploadVideo() {
  const title = document.getElementById("videoTitle").value;
  const file = document.getElementById("videoFile").files[0];
  if (!file || !title) return alert("Заполните данные");

  const reader = new FileReader();
  reader.onload = function(e) {
    const video = {
      id: Date.now(),
      title,
      url: e.target.result,
      owner: currentUser.login,
      likes: [], dislikes: [], comments: [], restricted: false
    };
    const tx = db.transaction("videos", "readwrite");
    tx.objectStore("videos").add(video);
    tx.oncomplete = () => { loadVideos(); document.getElementById("videoTitle").value = ""; };
  };
  reader.readAsDataURL(file);
}

function loadVideos() {
  const tx = db.transaction("videos", "readonly");
  tx.objectStore("videos").getAll().onsuccess = (e) => renderVideos(e.target.result.reverse());
}

// ФУНКЦИИ АДМИНИСТРАТОРА
function loadUserVideos(username) {
  if (!currentUser || currentUser.role !== "ADMIN") return;
  const tx = db.transaction("videos", "readonly");
  tx.objectStore("videos").getAll().onsuccess = (e) => {
    const filtered = e.target.result.filter(v => v.owner === username);
    renderVideos(filtered.reverse());
  };
}

function resetAdminFilter() {
  document.getElementById("adminSearchUser").value = "";
  loadVideos();
}

function restrictVideo(id) {
  const tx = db.transaction("videos", "readwrite");
  const store = tx.objectStore("videos");
  store.get(id).onsuccess = (e) => {
    const video = e.target.result;
    video.restricted = !video.restricted;
    store.put(video);
    loadVideos();
  };
}

// Рендеринг интерфейса
function renderVideos(videos) {
  const container = document.getElementById("videosContainer");
  container.innerHTML = "";

  videos.forEach(video => {
    const div = document.createElement("div");
    div.className = "video-card";
    div.innerHTML = `
      ${video.restricted ? '<div class="restricted">ДОСТУП ОГРАНИЧЕН АДМИНИСТРАТОРОМ</div>' : `<video controls src="${video.url}"></video>`}
      <div class="video-info">
        <div class="video-title">${video.title}</div>
        <div class="video-owner" style="${currentUser?.role === 'ADMIN' ? 'color:var(--primary); cursor:pointer' : ''}" 
             onclick="if(currentUser?.role === 'ADMIN') { document.getElementById('adminSearchUser').value='${video.owner}'; loadUserVideos('${video.owner}') }">
          Автор: ${video.owner}
        </div>
        <div class="actions">
          <button class="action-btn" onclick="vote(${video.id}, 'likes')">👍 ${video.likes.length}</button>
          <button class="action-btn" onclick="vote(${video.id}, 'dislikes')">👎 ${video.dislikes.length}</button>
        </div>
        ${video.comments.map(c => `<div class="comment"><div class="comment-user">${c.user}</div>${c.text}</div>`).join("")}
        ${currentUser ? `
          <div style="display:flex; gap:5px; margin-top:10px;">
            <input type="text" id="c-${video.id}" placeholder="Ваш комментарий" style="margin-bottom:0; padding:8px">
            <button class="primary" onclick="addComment(${video.id})" style="padding:8px 15px">✓</button>
          </div>
        ` : ""}
        ${currentUser?.role === "ADMIN" ? `
          <button class="secondary" onclick="restrictVideo(${video.id})" style="width:100%; margin-top:15px;">
            ${video.restricted ? "Разблокировать" : "Ограничить доступ"}
          </button>
        ` : ""}
      </div>
    `;
    container.appendChild(div);
  });
}

// Лайки и комментарии (упрощенная логика)
function vote(id, type) {
  if (!currentUser) return alert("Нужна авторизация");
  const tx = db.transaction("videos", "readwrite");
  const store = tx.objectStore("videos");
  store.get(id).onsuccess = (e) => {
    const v = e.target.result;
    if (!v[type].includes(currentUser.login)) {
      v[type].push(currentUser.login);
      store.put(v);
      loadVideos();
    }
  };
}

function addComment(id) {
  const text = document.getElementById(`c-${id}`).value;
  if (!text) return;
  const tx = db.transaction("videos", "readwrite");
  const store = tx.objectStore("videos");
  store.get(id).onsuccess = (e) => {
    const v = e.target.result;
    v.comments.push({ user: currentUser.login, text });
    store.put(v);
    loadVideos();
  };
}