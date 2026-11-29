// The archive stays in the reader. Report construction has no archive parameter.
const TraceReader = (() => {
  const MiB = 1024 * 1024;
  const limits = {archive: 128 * MiB, entry: 32 * MiB, text: 96 * MiB, image: 8 * MiB, rows: 200000};
  const text = value => typeof value === 'string' ? value.replace(/\x1b\[[0-9;]*m/g, '').slice(0, 1600) : '';
  const numeric = value => Number.isFinite(value) ? value : null;

  function inflate(entry, maximum) {
    if (!entry || entry.dir) throw Error('The requested archive member is missing.');
    if (entry._data?.uncompressedSize > maximum) throw Error('An archive member exceeds the local reading limit.');
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      const stream = entry.internalStream('uint8array');
      stream.on('data', bytes => {
        size += bytes.length;
        if (size > maximum) {
          stream.pause();
          reject(Error('The expanded archive exceeds the local reading limit.'));
        } else chunks.push(bytes);
      }).on('error', reject).on('end', () => resolve(new Blob(chunks))).resume();
    });
  }

  // Playwright encodes unchanged DOM subtrees as [snapshotsBack, postorderIndex].
  // Store shared subtrees and harvest only literal text, never DOM attributes or HTML.
  function snapshotText(snapshot, history) {
    const index = [];
    const ignored = new Set(['HEAD','SCRIPT','STYLE','NOSCRIPT','TEXTAREA','INPUT','TEMPLATE']);
    function decode(node, depth) {
      if (depth > 250 || index.length > 200000) throw Error('A DOM snapshot exceeds the local reading limit.');
      if (typeof node === 'string') {
        const value = text(node).trim();
        index.push(value);
        return value;
      }
      if (!Array.isArray(node)) return null;
      if (Array.isArray(node[0])) {
        const [back, id] = node[0];
        return history[history.length - back]?.[id] ?? null;
      }
      const children = [];
      for (const child of node.slice(1)) {
        const value = decode(child, depth + 1);
        if (value !== null) children.push(value);
      }
      const value = ignored.has(String(node[0]).toUpperCase()) ? null : children;
      index.push(value);
      return value;
    }
    const root = decode(snapshot.html, 0);
    history.push(index);
    const found = new Set(), seen = new Set();
    function collect(value) {
      if (found.size >= 80 || seen.has(value) || value === null) return;
      seen.add(value);
      if (typeof value === 'string') { if (value) found.add(value); }
      else for (const child of value) collect(child);
    }
    collect(root);
    return [...found];
  }

  function requestFields(event) {
    const req = event.request || {};
    let path = '';
    try {
      const url = new URL(req.url);
      if (['https:', 'http:'].includes(url.protocol)) path = text(url.pathname);
    } catch {}
    return {method: text(req.method), status: numeric(event.response?.status), path};
  }

  async function read(data) {
    if (data.byteLength > limits.archive) throw Error('Choose a ZIP smaller than 128 MiB.');
    const zip = await JSZip.loadAsync(data);
    const members = Object.values(zip.files);
    if (members.length > 30000) throw Error('The archive contains too many files.');
    const traces = members.filter(f => !f.dir && f.name.endsWith('.trace'));
    if (!traces.length) throw Error('No Playwright .trace stream found. Open a trace ZIP from a recorded test.');
    let bytes = 0, lines = 0;
    const actions = [], requests = [], frames = new Map(), versions = new Set();
    async function scan(file, visit) {
      const blob = await inflate(file, Math.min(limits.entry, limits.text - bytes));
      bytes += blob.size;
      const content = await blob.text();
      let offset = 0;
      while (offset < content.length) {
        const newline = content.indexOf('\n', offset);
        const end = newline < 0 ? content.length : newline;
        const line = content.slice(offset, end).trim();
        offset = end + 1;
        if (!line) continue;
        if (++lines > limits.rows) throw Error('The trace contains too many events.');
        let row;
        try { row = JSON.parse(line); } catch { throw Error('The trace contains an incomplete or invalid event.'); }
        if (row && typeof row === 'object') visit(row);
      }
    }
    for (const [source, file] of traces.entries()) {
      const calls = new Map(), histories = new Map();
      const frameKey = id => JSON.stringify([source, id]);
      await scan(file, e => {
        if (e.type === 'context-options') versions.add(e.version);
        if (e.type === 'before' || e.type === 'action') {
          const action = {name: text(e.method) || 'Action', start: numeric(e.startTime), end: null, state: 'Unfinished',
            recordedTitle: text(e.title || e.apiName), source: e.class === 'Test' ? 'Runner' : 'Browser',
            target: text(e.params?.selector), error: '', page: frameKey(e.pageId), texts: []};
          calls.set(e.callId, action);
          actions.push(action);
        }
        if (e.type === 'after' || e.type === 'action') {
          const a = calls.get(e.callId);
          if (a) {
            a.end = numeric(e.endTime);
            a.state = e.error ? 'Failed' : 'Completed';
            a.error = text(e.error?.message);
          }
        }
        if (e.type === 'error') actions.push({name:'Test error', start:numeric(e.time ?? e.timestamp), end:null,
          state:'Failed', source:'Runner', target:'', error:text(e.message), texts:[], page:null});
        if (e.type === 'frame-snapshot' && e.snapshot?.isMainFrame) {
          const s = e.snapshot;
          if (!histories.has(s.frameId)) histories.set(s.frameId, []);
          const values = snapshotText(s, histories.get(s.frameId));
          const a = calls.get(s.callId);
          if (a) { a.texts = values; a.page = frameKey(s.pageId); }
        }
        if (e.type === 'screencast-frame' && typeof e.pageId === 'string' && Number.isFinite(e.timestamp)) {
          const key = frameKey(e.pageId), resource = e.sha1 ?? e.file;
          if (typeof resource !== 'string' || !/^[\w@.\-]+$/.test(resource)) return;
          const prefix = file.name.slice(0, file.name.lastIndexOf('/') + 1);
          const member = zip.file(prefix + 'resources/' + resource) || zip.file('resources/' + resource);
          if (!member) return;
          if (!frames.has(key)) frames.set(key, []);
          frames.get(key).push({time:e.timestamp, member});
        }
      });
    }
    for (const f of members.filter(f => !f.dir && f.name.endsWith('.network'))) {
      await scan(f, e => { if (e.type === 'resource-snapshot' && e.snapshot?.request) requests.push(requestFields(e.snapshot)); });
    }
    if (!actions.length && !requests.length) throw Error('No supported actions or requests found in this trace.');
    actions.sort((a,b) => (a.start ?? Infinity) - (b.start ?? Infinity));
    for (const list of frames.values()) list.sort((a,b) => a.time - b.time);
    async function frame(action) {
      const list = frames.get(action.page) || [];
      const end = action.end ?? action.start;
      if (end === null) return null;
      let lo = 0, hi = list.length;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (list[mid].time <= end) lo = mid + 1; else hi = mid;
      }
      if (!lo) return null;
      const blob = await inflate(list[lo-1].member, limits.image);
      const sig = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
      const jpeg = sig[0] === 255 && sig[1] === 216 && sig[2] === 255;
      const png = sig[0] === 137 && sig[1] === 80 && sig[2] === 78 && sig[3] === 71;
      if (!jpeg && !png) return null;
      return {blob:blob.slice(0, blob.size, jpeg ? 'image/jpeg' : 'image/png'), age:Math.round(end-list[lo-1].time)};
    }
    return {actions, requests, versions:[...versions], frame};
  }
  return {read};
})();
