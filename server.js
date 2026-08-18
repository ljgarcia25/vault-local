const express = require('express');
const session = require('express-session');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { sendResetEmail } = require('./mailer');

// ---------- Load config ----------
const CONFIG_PATH = path.join(__dirname, 'config.json');
if (!fs.existsSync(CONFIG_PATH)) {
  console.error('No config.json found. Run "node setup.js" first.');
  process.exit(1);
}
const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
const ROOT = config.storagePath;

if (!fs.existsSync(ROOT)) {
  console.error(`Storage path "${ROOT}" doesn't exist. Check config.json or your drive connection.`);
  process.exit(1);
}
if (!Array.isArray(config.users) || config.users.length === 0) {
  console.error('No users found in config.json. Run "node add-user.js" to create one.');
  process.exit(1);
}

function hash(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function findUser(username) {
  return config.users.find(u => u.username.toLowerCase() === (username || '').toLowerCase());
}

// Each user is confined to their own folder: ROOT/<username>/
function userRoot(username) {
  return path.join(ROOT, username);
}

// Prevents ../../ tricks from escaping a user's own folder.
function safeResolve(username, relativePath) {
  const base = userRoot(username);
  const target = path.resolve(base, '.' + path.sep + (relativePath || ''));
  if (!target.startsWith(base)) {
    throw new Error('Invalid path');
  }
  return target;
}

// ---------- App setup ----------
const app = express();
app.use(express.json());
app.use(session({
  secret: config.sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 30 * 24 * 60 * 60 * 1000 } // 30 days
}));

function requireAuth(req, res, next) {
  if (req.session && req.session.username) return next();
  return res.status(401).json({ error: 'Not signed in' });
}

// ---------- Git version ----------
function getGitVersion() {
  try {
    const { execSync } = require('child_process');
    const opts = { cwd: __dirname, stdio: ['ignore', 'pipe', 'ignore'] };
    const hash = execSync('git rev-parse --short HEAD', opts).toString().trim();
    const date = execSync('git log -1 --format=%cd --date=short', opts).toString().trim();
    return `${hash} · ${date}`;
  } catch {
    return 'no git info';
  }
}

app.get('/api/version', (req, res) => {
  res.json({ version: getGitVersion() });
});

// ---------- Auth ----------
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  const user = findUser(username);
  if (user && password && hash(password) === user.passwordHash) {
    req.session.username = user.username;
    fs.mkdirSync(userRoot(user.username), { recursive: true });
    return res.json({ ok: true, username: user.username });
  }
  return res.status(401).json({ error: 'Wrong username or password' });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/session', (req, res) => {
  res.json({
    authed: !!(req.session && req.session.username),
    username: req.session ? req.session.username : null
  });
});

// ---------- Signup ----------
app.post('/api/signup', (req, res) => {
  const { username, password, email, inviteCode } = req.body;

  if (!config.inviteCode || inviteCode !== config.inviteCode) {
    return res.status(403).json({ error: 'Invalid invite code.' });
  }

  const trimmedUsername = (username || '').trim();
  if (!trimmedUsername || /\s/.test(trimmedUsername)) {
    return res.status(400).json({ error: 'Username cannot be empty or contain spaces.' });
  }
  if (!password) {
    return res.status(400).json({ error: 'Password cannot be empty.' });
  }
  if (findUser(trimmedUsername)) {
    return res.status(409).json({ error: 'That username is already taken.' });
  }

  const newUser = { username: trimmedUsername, email: (email || '').trim(), passwordHash: hash(password) };
  config.users.push(newUser);
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
  fs.mkdirSync(userRoot(trimmedUsername), { recursive: true });

  req.session.username = trimmedUsername;
  res.json({ ok: true, username: trimmedUsername });
});

// ---------- Password reset ----------
const resetTokens = new Map(); // token -> { username, expiry }

app.post('/api/forgot-password', async (req, res) => {
  // Always respond generically so callers can't enumerate valid usernames
  const genericOk = () => res.json({ ok: true });

  const user = findUser((req.body.username || '').trim());
  if (!user || !user.email) return genericOk();

  const token = crypto.randomBytes(32).toString('hex');
  resetTokens.set(token, { username: user.username, expiry: Date.now() + 3600 * 1000 });

  const resetLink = `${(config.publicUrl || '').replace(/\/$/, '')}/reset.html?token=${token}`;
  try {
    await sendResetEmail(config, user.email, resetLink);
  } catch (err) {
    console.error('Failed to send reset email:', err.message);
  }
  genericOk();
});

app.post('/api/reset-password', (req, res) => {
  const { token, newPassword } = req.body;
  if (!token || !newPassword) return res.status(400).json({ error: 'Missing token or password.' });

  const entry = resetTokens.get(token);
  if (!entry) return res.status(400).json({ error: 'Invalid or expired reset link.' });
  if (Date.now() > entry.expiry) {
    resetTokens.delete(token);
    return res.status(400).json({ error: 'Reset link has expired. Please request a new one.' });
  }

  const user = findUser(entry.username);
  if (!user) return res.status(400).json({ error: 'User not found.' });

  user.passwordHash = hash(newPassword);
  resetTokens.delete(token);
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
  res.json({ ok: true });
});

// ---------- List files/folders ----------
app.get('/api/files', requireAuth, (req, res) => {
  try {
    const dir = safeResolve(req.session.username, req.query.path || '');
    fs.mkdirSync(dir, { recursive: true });
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const items = entries.map(entry => {
      const full = path.join(dir, entry.name);
      const stat = fs.statSync(full);
      return {
        name: entry.name,
        isFolder: entry.isDirectory(),
        size: entry.isDirectory() ? null : stat.size,
        modified: stat.mtime
      };
    });
    items.sort((a, b) => {
      if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    res.json({ items });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ---------- Upload ----------
const upload = multer({ storage: multer.memoryStorage() });
app.post('/api/upload', requireAuth, upload.array('files'), (req, res) => {
  try {
    const targetDir = safeResolve(req.session.username, req.body.path || '');
    fs.mkdirSync(targetDir, { recursive: true });
    for (const file of req.files) {
      const dest = path.join(targetDir, file.originalname);
      fs.writeFileSync(dest, file.buffer);
    }
    res.json({ ok: true, count: req.files.length });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ---------- Download ----------
app.get('/api/download', requireAuth, (req, res) => {
  try {
    const filePath = safeResolve(req.session.username, req.query.path);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      return res.status(404).json({ error: 'File not found' });
    }
    res.download(filePath);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ---------- Delete ----------
app.delete('/api/file', requireAuth, (req, res) => {
  try {
    const targetPath = safeResolve(req.session.username, req.query.path);
    const stat = fs.statSync(targetPath);
    if (stat.isDirectory()) {
      fs.rmSync(targetPath, { recursive: true, force: true });
    } else {
      fs.unlinkSync(targetPath);
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ---------- Create folder ----------
app.post('/api/folder', requireAuth, (req, res) => {
  try {
    const targetDir = safeResolve(req.session.username, path.join(req.body.path || '', req.body.name));
    fs.mkdirSync(targetDir, { recursive: true });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ---------- Storage usage summary (this user's folder only) ----------
app.get('/api/usage', requireAuth, (req, res) => {
  function dirSize(dir) {
    let total = 0;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      total += entry.isDirectory() ? dirSize(full) : fs.statSync(full).size;
    }
    return total;
  }
  try {
    const base = userRoot(req.session.username);
    fs.mkdirSync(base, { recursive: true });
    res.json({ totalBytes: dirSize(base) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ---------- Serve frontend ----------
app.use(express.static(path.join(__dirname, 'public')));

app.listen(config.port, '0.0.0.0', () => {
  console.log(`\nVault is running.`);
  console.log(`On this computer: http://localhost:${config.port}`);
  console.log(`On your home WiFi from another device: http://<this-computer's-IP>:${config.port}`);
  console.log(`Registered users: ${config.users.map(u => u.username).join(', ')}`);
  console.log(`Storing files in: ${ROOT}\n`);
});
