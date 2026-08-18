let currentPath = '';
let allFiles = [];
let selectMode = false;
let selectedPaths = new Set();
let viewerImages = [];   // list of {path, name} for images in current folder view
let viewerIndex = -1;

// ---------- Auth ----------
async function checkSession(){
  const res = await fetch('/api/session');
  const data = await res.json();
  if(data.authed){ showApp(data.username); } else { showLogin(); }
}

// Pre-fill saved username if Remember me was previously checked
const _saved = localStorage.getItem('vault_username');
if(_saved){
  document.getElementById('usernameInput').value = _saved;
  document.getElementById('rememberMe').checked = true;
}

document.getElementById('signInBtn').onclick = async () => {
  const username = document.getElementById('usernameInput').value.trim();
  const password = document.getElementById('passwordInput').value;
  const errEl = document.getElementById('loginError');
  errEl.style.display = 'none';

  const res = await fetch('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  const data = await res.json();
  if(res.ok){
    if(document.getElementById('rememberMe').checked){
      localStorage.setItem('vault_username', username);
    } else {
      localStorage.removeItem('vault_username');
    }
    showApp(data.username);
  } else {
    errEl.textContent = data.error || 'Sign in failed.';
    errEl.style.display = 'block';
  }
};

document.getElementById('usernameInput').addEventListener('keydown', e => {
  if(e.key === 'Enter') document.getElementById('passwordInput').focus();
});
document.getElementById('passwordInput').addEventListener('keydown', e => {
  if(e.key === 'Enter') document.getElementById('signInBtn').click();
});

// Helper: show only one panel on the login screen
function showLoginPanel(id) {
  ['#loginScreen .login-box', '#signupBox', '#forgotBox'].forEach(sel => {
    const el = sel.startsWith('#loginScreen')
      ? document.querySelector(sel)
      : document.getElementById(sel.slice(1));
    if(el) el.style.display = 'none';
  });
  const target = id === 'main'
    ? document.querySelector('#loginScreen .login-box')
    : document.getElementById(id);
  if(target) target.style.display = 'block';
}

// ---------- Signup ----------
document.getElementById('signupLink').onclick = () => {
  showLoginPanel('signupBox');
  document.getElementById('signupError').style.display = 'none';
};
document.getElementById('backToLoginFromSignup').onclick = () => showLoginPanel('main');
document.getElementById('signupBtn').onclick = async () => {
  const username = document.getElementById('signupUsername').value.trim();
  const password = document.getElementById('signupPassword').value;
  const email    = document.getElementById('signupEmail').value.trim();
  const inviteCode = document.getElementById('signupInviteCode').value.trim();
  const errEl = document.getElementById('signupError');
  errEl.style.display = 'none';
  if(!username || !password || !inviteCode){
    errEl.textContent = 'Username, password, and invite code are required.';
    errEl.style.display = 'block';
    return;
  }
  const res = await fetch('/api/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, email, inviteCode })
  });
  const data = await res.json();
  if(res.ok){
    showApp(data.username);
  } else {
    errEl.textContent = data.error || 'Sign up failed.';
    errEl.style.display = 'block';
  }
};
document.getElementById('signupInviteCode').addEventListener('keydown', e => {
  if(e.key === 'Enter') document.getElementById('signupBtn').click();
});

// ---------- Forgot password ----------
document.getElementById('forgotLink').onclick = () => {
  showLoginPanel('forgotBox');
  document.getElementById('forgotUsername').value = document.getElementById('usernameInput').value;
  document.getElementById('forgotError').style.display = 'none';
  document.getElementById('forgotSuccess').style.display = 'none';
};
document.getElementById('backToLogin').onclick = () => showLoginPanel('main');
document.getElementById('sendResetBtn').onclick = async () => {
  const username = document.getElementById('forgotUsername').value.trim();
  const errEl = document.getElementById('forgotError');
  const okEl = document.getElementById('forgotSuccess');
  errEl.style.display = 'none';
  okEl.style.display = 'none';
  if(!username){ errEl.textContent = 'Please enter your username.'; errEl.style.display = 'block'; return; }
  const res = await fetch('/api/forgot-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username })
  });
  if(res.ok){
    okEl.textContent = 'If that username is registered, a reset link has been sent to the email on file. Check your inbox.';
    okEl.style.display = 'block';
    document.getElementById('sendResetBtn').disabled = true;
  } else {
    errEl.textContent = 'Something went wrong. Please try again.';
    errEl.style.display = 'block';
  }
};
document.getElementById('forgotUsername').addEventListener('keydown', e => {
  if(e.key === 'Enter') document.getElementById('sendResetBtn').click();
});

document.getElementById('signOutBtn').onclick = async () => {
  await fetch('/api/logout', { method: 'POST' });
  showLogin();
};

function showApp(username){
  document.getElementById('loginScreen').style.display = 'none';
  document.getElementById('app').style.display = 'block';
  document.getElementById('whoAmI').textContent = username || '';
  loadFiles();
}
function showLogin(){
  document.getElementById('loginScreen').style.display = 'flex';
  document.getElementById('app').style.display = 'none';
  showLoginPanel('main');
}

// ---------- File browsing ----------
async function loadFiles(){
  const grid = document.getElementById('fileGrid');
  grid.innerHTML = '<div class="empty-state"><p>Loading...</p></div>';

  const res = await fetch('/api/files?path=' + encodeURIComponent(currentPath));
  if(!res.ok){
    grid.innerHTML = '<div class="empty-state"><p>Could not load files.</p></div>';
    return;
  }
  const data = await res.json();
  allFiles = data.items;
  renderBreadcrumbs();
  renderGrid(allFiles);
  updateStorageMeter();
}

function renderBreadcrumbs(){
  const el = document.getElementById('breadcrumbs');
  const parts = currentPath.split('/').filter(Boolean);
  let html = `<button data-path="">Vault</button>`;
  let acc = '';
  parts.forEach((p, i) => {
    acc += p + '/';
    if(i === parts.length - 1){
      html += ` / <span class="current">${escapeHtml(p)}</span>`;
    } else {
      html += ` / <button data-path="${acc}">${escapeHtml(p)}</button>`;
    }
  });
  el.innerHTML = html;
  el.querySelectorAll('button').forEach(b => {
    b.onclick = () => { currentPath = b.dataset.path; loadFiles(); };
  });
}

function renderGrid(files){
  const grid = document.getElementById('fileGrid');
  if(files.length === 0){
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1">
      <div class="icon">📂</div>
      <p>Nothing here yet. Drop files or click Upload.</p>
    </div>`;
    return;
  }

  // Build the list of images in this view, in display order, for the viewer's prev/next.
  viewerImages = files
    .filter(f => !f.isFolder && isImageExt(f.name))
    .map(f => ({ path: (currentPath ? currentPath + '/' : '') + f.name, name: f.name }));

  grid.innerHTML = '';
  files.forEach(f => {
    const card = document.createElement('div');
    card.className = 'file-card' + (f.isFolder ? ' folder' : '') + (selectMode ? ' selectable' : '');
    const itemPath = (currentPath ? currentPath + '/' : '') + f.name;
    const isSelected = selectedPaths.has(itemPath);
    if(isSelected) card.classList.add('selected');

    const checkboxHtml = selectMode
      ? `<div class="select-checkbox${isSelected ? ' checked' : ''}">${isSelected ? '✓' : ''}</div>`
      : '';

    if(f.isFolder){
      card.innerHTML = `${checkboxHtml}<div class="icon">📁</div><div class="name">${escapeHtml(f.name)}</div><div class="meta">folder</div>`;
      card.onclick = () => {
        if(selectMode){ toggleSelect(itemPath); return; }
        currentPath = itemPath; loadFiles();
      };
    } else {
      const ext = f.name.split('.').pop().toLowerCase();
      const isImage = isImageExt(f.name);
      const size = formatBytes(f.size || 0);
      const delBtn = selectMode ? '' : `<button class="del-btn" title="Delete">✕</button>`;

      if(isImage){
        card.innerHTML = `${checkboxHtml}${delBtn}<img class="thumb" src="/api/download?path=${encodeURIComponent(itemPath)}" loading="lazy">
          <div class="name">${escapeHtml(f.name)}</div><div class="meta">${size}</div>`;
      } else {
        card.innerHTML = `${checkboxHtml}${delBtn}<div class="icon">${iconFor(ext)}</div>
          <div class="name">${escapeHtml(f.name)}</div><div class="meta">${size}</div>`;
      }

      card.onclick = (e) => {
        if(selectMode){ toggleSelect(itemPath); return; }
        if(e.target.classList.contains('del-btn')) return;
        if(isImage){
          openViewer(itemPath);
        } else {
          window.location.href = '/api/download?path=' + encodeURIComponent(itemPath);
        }
      };
      if(!selectMode){
        card.querySelector('.del-btn').onclick = (e) => {
          e.stopPropagation();
          deleteItem(itemPath, f.name);
        };
      }
    }
    grid.appendChild(card);
  });
}

function isImageExt(name){
  const ext = name.split('.').pop().toLowerCase();
  return ['jpg','jpeg','png','gif','webp','svg'].includes(ext);
}

// ---------- Selection mode ----------
document.getElementById('selectModeBtn').onclick = () => {
  selectMode = true;
  selectedPaths.clear();
  document.getElementById('selectionBar').style.display = 'flex';
  updateSelectionCount();
  renderGrid(allFiles);
};

document.getElementById('cancelSelectBtn').onclick = () => {
  selectMode = false;
  selectedPaths.clear();
  document.getElementById('selectionBar').style.display = 'none';
  renderGrid(allFiles);
};

document.getElementById('selectAllBtn').onclick = () => {
  allFiles.forEach(f => {
    const itemPath = (currentPath ? currentPath + '/' : '') + f.name;
    selectedPaths.add(itemPath);
  });
  updateSelectionCount();
  renderGrid(allFiles);
};

document.getElementById('deleteSelectedBtn').onclick = async () => {
  if(selectedPaths.size === 0) return;
  if(!confirm(`Delete ${selectedPaths.size} item(s)? This can't be undone.`)) return;

  const paths = Array.from(selectedPaths);
  let failed = 0;
  for(const p of paths){
    const res = await fetch('/api/file?path=' + encodeURIComponent(p), { method: 'DELETE' });
    if(!res.ok) failed++;
  }
  showToast(failed ? `Deleted ${paths.length - failed}, ${failed} failed` : `Deleted ${paths.length} item(s)`);
  selectedPaths.clear();
  selectMode = false;
  document.getElementById('selectionBar').style.display = 'none';
  loadFiles();
};

function toggleSelect(itemPath){
  if(selectedPaths.has(itemPath)) selectedPaths.delete(itemPath);
  else selectedPaths.add(itemPath);
  updateSelectionCount();
  renderGrid(allFiles);
}

function updateSelectionCount(){
  document.getElementById('selectionCount').textContent = `${selectedPaths.size} selected`;
}

// ---------- Photo viewer ----------
function openViewer(itemPath){
  viewerIndex = viewerImages.findIndex(img => img.path === itemPath);
  if(viewerIndex === -1) return;
  showViewerImage();
  document.getElementById('viewerOverlay').classList.add('show');
}

function showViewerImage(){
  const img = viewerImages[viewerIndex];
  if(!img) return;
  document.getElementById('viewerImage').src = '/api/download?path=' + encodeURIComponent(img.path);
  document.getElementById('viewerCaption').textContent = `${img.name}  ·  ${viewerIndex + 1} of ${viewerImages.length}`;
}

function closeViewer(){
  document.getElementById('viewerOverlay').classList.remove('show');
  document.getElementById('viewerImage').src = '';
}

document.getElementById('viewerClose').onclick = closeViewer;
document.getElementById('viewerOverlay').addEventListener('click', (e) => {
  if(e.target.id === 'viewerOverlay') closeViewer();
});
document.getElementById('viewerPrev').onclick = () => {
  viewerIndex = (viewerIndex - 1 + viewerImages.length) % viewerImages.length;
  showViewerImage();
};
document.getElementById('viewerNext').onclick = () => {
  viewerIndex = (viewerIndex + 1) % viewerImages.length;
  showViewerImage();
};
document.addEventListener('keydown', (e) => {
  if(!document.getElementById('viewerOverlay').classList.contains('show')) return;
  if(e.key === 'Escape') closeViewer();
  if(e.key === 'ArrowLeft') document.getElementById('viewerPrev').click();
  if(e.key === 'ArrowRight') document.getElementById('viewerNext').click();
});

function iconFor(ext){
  const map = { pdf:'📄', doc:'📝', docx:'📝', xls:'📊', xlsx:'📊', csv:'📊',
    ppt:'📽️', pptx:'📽️', zip:'🗜️', mp3:'🎵', wav:'🎵', mp4:'🎬', mov:'🎬', txt:'📃', json:'🧾' };
  return map[ext] || '📄';
}
function formatBytes(bytes){
  if(bytes === 0) return '0 B';
  const k = 1024, sizes = ['B','KB','MB','GB'];
  const i = Math.floor(Math.log(bytes)/Math.log(k));
  return parseFloat((bytes/Math.pow(k,i)).toFixed(1)) + ' ' + sizes[i];
}
function escapeHtml(s){
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

async function updateStorageMeter(){
  const res = await fetch('/api/usage');
  if(!res.ok) return;
  const data = await res.json();
  document.getElementById('storageMeter').textContent = `${formatBytes(data.totalBytes)} total`;
}

// ---------- Upload ----------
document.getElementById('uploadBtn').onclick = () => document.getElementById('fileInput').click();
document.getElementById('fileInput').onchange = (e) => uploadFiles(e.target.files);

const dropZone = document.getElementById('dropZone');
dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-active'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-active'));
dropZone.addEventListener('drop', e => {
  e.preventDefault();
  dropZone.classList.remove('drag-active');
  uploadFiles(e.dataTransfer.files);
});

async function uploadFiles(fileList){
  const files = Array.from(fileList);
  if(files.length === 0) return;
  const progressEl = document.getElementById('uploadProgress');
  progressEl.style.display = 'block';
  progressEl.textContent = `Uploading ${files.length} file(s)...`;

  const formData = new FormData();
  formData.append('path', currentPath);
  files.forEach(f => formData.append('files', f));

  const res = await fetch('/api/upload', { method: 'POST', body: formData });
  progressEl.style.display = 'none';
  if(res.ok){
    showToast(`Uploaded ${files.length} file${files.length===1?'':'s'}`);
  } else {
    showToast('Upload failed');
  }
  loadFiles();
}

// ---------- Folders ----------
document.getElementById('newFolderBtn').onclick = async () => {
  const name = prompt('Folder name:');
  if(!name) return;
  const res = await fetch('/api/folder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: currentPath, name })
  });
  if(res.ok){ showToast('Folder created'); loadFiles(); }
  else { showToast('Could not create folder'); }
};

// ---------- Delete ----------
async function deleteItem(itemPath, name){
  if(!confirm(`Delete "${name}"? This can't be undone.`)) return;
  const res = await fetch('/api/file?path=' + encodeURIComponent(itemPath), { method: 'DELETE' });
  if(res.ok){ showToast('Deleted'); loadFiles(); }
  else { showToast('Delete failed'); }
}

// ---------- Search ----------
document.getElementById('searchInput').oninput = (e) => {
  const q = e.target.value.toLowerCase();
  if(!q){ renderGrid(allFiles); return; }
  renderGrid(allFiles.filter(f => f.name.toLowerCase().includes(q)));
};

// ---------- Toast ----------
let toastTimer;
function showToast(msg){
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

// ---------- Boot ----------
checkSession();
fetch('/api/version').then(r => r.json()).then(d => {
  document.getElementById('versionTag').textContent = d.version;
}).catch(() => {});
