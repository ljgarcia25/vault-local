// One-time setup: choose your storage folder and create your own account.
// Run this with: node setup.js

const readline = require('readline');
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

function ask(question) {
  return new Promise(resolve => rl.question(question, resolve));
}

function hash(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

(async () => {
  console.log('=== Vault Setup ===\n');

  const storagePath = await ask(
    'Paste the full path to your external drive/folder (e.g. F:\\VaultStorage): '
  );
  const cleanPath = storagePath.trim().replace(/^"|"$/g, '');

  if (!fs.existsSync(cleanPath)) {
    const create = await ask(`That folder doesn't exist yet. Create it? (y/n): `);
    if (create.trim().toLowerCase() === 'y') {
      fs.mkdirSync(cleanPath, { recursive: true });
      console.log('Folder created.\n');
    } else {
      console.log('Setup cancelled. Run again once the folder/drive is ready.');
      process.exit(1);
    }
  }

  console.log('\nNow set up your own account (this will be the first user).');
  const username = (await ask('Choose a username (no spaces): ')).trim();
  const password = await ask('Choose a password: ');
  const port = (await ask('Port to run on (press Enter for default 4321): ')).trim() || '4321';

  const config = {
    storagePath: path.resolve(cleanPath),
    port: parseInt(port, 10),
    sessionSecret: crypto.randomBytes(24).toString('hex'),
    users: [
      { username, passwordHash: hash(password.trim()) }
    ]
  };

  fs.writeFileSync(path.join(__dirname, 'config.json'), JSON.stringify(config, null, 2));
  fs.mkdirSync(path.join(config.storagePath, username), { recursive: true });

  console.log('\nSetup complete. Config saved to config.json.');
  console.log(`Storage folder: ${config.storagePath}`);
  console.log(`Your account: ${username}`);
  console.log(`\nTo add more accounts for friends/family, run: node add-user.js`);
  console.log(`Run "npm start" to launch Vault, then open http://localhost:${config.port}\n`);
  rl.close();
})();
