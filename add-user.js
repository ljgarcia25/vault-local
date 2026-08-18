// Add a new user account (e.g. for a friend or family member).
// Each user gets their own private folder that only they can access.
// Run this with: node add-user.js

const readline = require('readline');
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');

const CONFIG_PATH = path.join(__dirname, 'config.json');

if (!fs.existsSync(CONFIG_PATH)) {
  console.error('No config.json found. Run "node setup.js" first to create the initial setup.');
  process.exit(1);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
function ask(question) {
  return new Promise(resolve => rl.question(question, resolve));
}
function hash(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

(async () => {
  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));

  console.log('=== Add a new Vault user ===\n');
  console.log(`Current users: ${config.users.map(u => u.username).join(', ')}\n`);

  const username = (await ask('New username (no spaces): ')).trim();

  if (config.users.some(u => u.username.toLowerCase() === username.toLowerCase())) {
    console.log(`\nA user named "${username}" already exists. Choose a different username.`);
    rl.close();
    process.exit(1);
  }

  const password = await ask('Password for this user: ');
  const email = (await ask('Email address for this user (for password reset): ')).trim();

  config.users.push({ username, email, passwordHash: hash(password.trim()) });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
  fs.mkdirSync(path.join(config.storagePath, username), { recursive: true });

  console.log(`\nUser "${username}" created with their own private folder.`);
  console.log('Restart the server (Ctrl+C then "npm start") for this to take effect.\n');
  rl.close();
})();
