'use strict';
// RollFlip persistent user registry.
// Each successfully registered Roblox account is stored by Roblox user ID.
// Data is written to data/rollflip.json by default (or DATA_FILE if configured).
const fs = require('node:fs');
const path = require('node:path');

function load(filePath) {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (parsed && typeof parsed === 'object') {
      if (!parsed.users || typeof parsed.users !== 'object') parsed.users = {};
      if (!Array.isArray(parsed.audit)) parsed.audit = [];
      return parsed;
    }
  } catch (error) {
    if (error.code !== 'ENOENT') {
      try {
        const backup = filePath + '.bak';
        const parsed = JSON.parse(fs.readFileSync(backup, 'utf8'));
        if (parsed && typeof parsed === 'object') return {
          users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
          audit: Array.isArray(parsed.audit) ? parsed.audit : []
        };
      } catch (_) {}
      console.error('[users.js] Could not read user database:', error.message);
    }
  }
  return { users: {}, audit: [] };
}

function save(filePath, database) {
  const directory = path.dirname(filePath);
  fs.mkdirSync(directory, { recursive: true });
  const temporary = filePath + '.tmp';
  const contents = JSON.stringify(database, null, 2);
  if (fs.existsSync(filePath)) {
    try { fs.copyFileSync(filePath, filePath + '.bak'); } catch (_) {}
  }
  fs.writeFileSync(temporary, contents, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(temporary, filePath);
}

module.exports = { load, save };
