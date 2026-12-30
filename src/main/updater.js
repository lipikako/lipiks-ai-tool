// Finds new versions in Lipiks' own GitHub repository, downloads them, checks them, and installs them.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const pkg = require('../../package.json');

const REPO = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(pkg.updates?.repo || '') ? pkg.updates.repo : '';
const nums = v => String(v).replace(/^v/i, '').split(/[.+-]/).slice(0, 3).map(n => parseInt(n, 10) || 0);
const newer = (a, b) => { const x = nums(a), y = nums(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
const nice = v => { const [a, b, c] = nums(v); return c ? `${a}.${b || 0}.${c}` : `${a}.${b || 0}`; };

class Updater {
  constructor({ dir, version, fetchFn, tell, repo = REPO, api = 'https://api.github.com', files = 'https://github.com' }) {
    Object.assign(this, { dir, version, fetchFn, tell, repo, api, files }); this.found = null; this.file = ''; this.job = null;
    fs.rmSync(dir, { recursive: true, force: true });      // leftovers from the last update
  }
  async check() {
    if (!this.repo) return { state: 'unset' };
    let res;
    try { res = await this.fetchFn(`${this.api}/repos/${this.repo}/releases/latest`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'Lipiks-AI-Tool' }, cache: 'no-store', signal: AbortSignal.timeout(15000) }); }
    catch { throw new Error('Couldn’t check for updates. Check your internet connection, then try again.'); }
    if (res.status === 404) return { state: 'latest' };     // nothing published yet
    if (res.status === 403 || res.status === 429) throw new Error('Too many update checks from your internet connection. Try again in an hour.');
    if (!res.ok) throw new Error(`The update site isn’t working right now (error ${res.status}). Try again later.`);
    const r = await res.json().catch(() => null);
    if (!r || !r.tag_name || !newer(r.tag_name, this.version)) return { state: 'latest' };
    const a = (r.assets || []).find(x => /\.exe$/i.test(x.name || '') && x.state !== 'starter');
    const sum = /^sha256:([0-9a-f]{64})$/i.exec(a?.digest || '');
    // Only ever a file from this repository's own releases, and only with a fingerprint to check it against.
    if (!a || !sum || !String(a.browser_download_url).startsWith(`${this.files}/${this.repo}/releases/download/`)) return { state: 'latest' };
    this.found = { version: nice(r.tag_name), url: a.browser_download_url, size: a.size, sha: sum[1].toLowerCase() };
    return { state: 'new', version: this.found.version, size: a.size };
  }
  download() { return this.job || (this.job = this.fetchIt().finally(() => { this.job = null; })); }
  async fetchIt() {
    if (!this.found) throw new Error('Check for updates first.');
    const { url, size, sha, version } = this.found, to = path.join(this.dir, 'Lipiks-AI-Tool-Setup.exe');
    if (this.file && fs.existsSync(this.file)) return { version };
    fs.mkdirSync(this.dir, { recursive: true });
    const hash = crypto.createHash('sha256'); let got = 0, last = 0, out;
    try {
      const res = await this.fetchFn(url, { headers: { 'user-agent': 'Lipiks-AI-Tool' } });
      if (!res.ok) throw new Error('status');
      out = await fs.promises.open(to, 'w');
      for await (const part of res.body) {
        got += part.length; if (got > size) throw new Error('size');
        hash.update(part); await out.write(part);
        if (Date.now() - last > 150) { last = Date.now(); this.tell({ got, size }); }
      }
      await out.close(); out = null;
    } catch (e) {
      if (out) await out.close().catch(() => {}); fs.rmSync(to, { force: true });
      if (e.code === 'ENOSPC') throw new Error('There isn’t enough space on your PC to download the update.');
      throw new Error('The update didn’t finish downloading. Your current version still works. Try again.');
    }
    if (got !== size || hash.digest('hex') !== sha) { fs.rmSync(to, { force: true }); throw new Error('The update file was damaged on the way, so it wasn’t installed. Try again.'); }
    this.file = to; this.tell({ got: size, size });
    return { version };
  }
}
module.exports = { Updater, newer, nice, REPO };
