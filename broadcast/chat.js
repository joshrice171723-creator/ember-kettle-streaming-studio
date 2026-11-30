const channel = 'joshriceplays171723';
const messages = document.getElementById('messages');
const statusLine = document.getElementById('status');
const overlayConfig = Object.assign({
  followerCount: null,
  followerGoal: null,
  tipUrl: '',
  track: '',
  artist: '',
}, window.STREAM_OVERLAY_CONFIG || {});
let retry = 1000;
let alertTimer;

function updateOverlay() {
  if (Number.isFinite(overlayConfig.followerCount) && Number.isFinite(overlayConfig.followerGoal) && overlayConfig.followerGoal > 0) {
    const count = Math.max(0, overlayConfig.followerCount);
    const goal = overlayConfig.followerGoal;
    document.getElementById('goal-count').textContent = `${count} / ${goal}`;
    document.getElementById('goal-note').textContent = count >= goal ? 'Goal reached' : `${Math.round(count / goal * 100)}% of the way`;
    document.getElementById('goal-fill').style.width = `${Math.min(100, count / goal * 100)}%`;
    document.querySelector('.goal').classList.add('enabled');
  }
  if (overlayConfig.tipUrl && /^https?:\/\//i.test(overlayConfig.tipUrl)) {
    const link = document.getElementById('tips');
    link.href = overlayConfig.tipUrl;
    link.classList.add('enabled');
  }
  if (overlayConfig.track) {
    document.getElementById('track-title').textContent = overlayConfig.track;
    document.getElementById('track-artist').textContent = overlayConfig.artist || '';
    document.querySelector('.now-playing').classList.add('enabled');
  }
  const labels = [
    ['lastFollower', 'last-follower'],
    ['lastSubscription', 'last-sub'],
    ['lastCheer', 'last-cheer'],
    ['lastTip', 'last-tip'],
  ];
  for (const [setting, elementId] of labels) {
    if (overlayConfig[setting]) document.getElementById(elementId).textContent = overlayConfig[setting];
  }
}

function showAlert(text) {
  const alert = document.getElementById('alert');
  document.getElementById('alert-text').textContent = text;
  alert.classList.add('show');
  clearTimeout(alertTimer);
  alertTimer = setTimeout(() => {
    alert.classList.remove('show');
    document.getElementById('alert-text').textContent = 'STREAM ALERTS';
  }, 6500);
}

function appendEmotes(row, content, encodedEmotes = '') {
  const ranges = [];
  for (const group of encodedEmotes.split('/')) {
    const colon = group.indexOf(':');
    if (colon < 1) continue;
    const id = group.slice(0, colon);
    for (const range of group.slice(colon + 1).split(',')) {
      const [start, end] = range.split('-').map(Number);
      if (Number.isInteger(start) && Number.isInteger(end) && end >= start && end < content.length) ranges.push({ id, start, end });
    }
  }
  ranges.sort((a, b) => a.start - b.start);
  let offset = 0;
  for (const emote of ranges) {
    if (emote.start < offset) continue;
    row.append(document.createTextNode(content.slice(offset, emote.start)));
    const image = document.createElement('img');
    image.className = 'emote';
    image.alt = content.slice(emote.start, emote.end + 1);
    image.src = `https://static-cdn.jtvnw.net/emoticons/v2/${encodeURIComponent(emote.id)}/default/dark/2.0`;
    image.referrerPolicy = 'no-referrer';
    row.append(image);
    offset = emote.end + 1;
  }
  row.append(document.createTextNode(content.slice(offset)));
}

function decodeTag(value = '') {
  const escapes = {s:' ', ':':';', n:' ', r:' ', '\\':'\\'};
  return value.replace(/\\(.)/g, (_, key) => escapes[key] ?? key);
}
function receive(line, socket) {
  if (line.startsWith('PING ')) { socket.send('PONG ' + line.slice(5)); return; }
  const match = line.match(/^(?:@([^ ]+) )?(?::([^ ]+) )?(\w+) (.*)$/);
  if (!match) return;
  const [, raw = '', sender = '', command, args] = match;
  const tags = Object.fromEntries(raw.split(';').map(tag => {
    const i = tag.indexOf('=');
    return [tag.slice(0,i),decodeTag(tag.slice(i+1))];
  }));
  if (command === '366') {
    retry = 1000;
    statusLine.textContent = 'Connected to Twitch';
    statusLine.classList.add('connected');
    statusLine.classList.remove('reconnecting');
    return;
  }
  if (command === 'RECONNECT') { socket.close(); return; }
  const body = args.includes(' :') ? args.slice(args.indexOf(' :') + 2) : '';
  if (command === 'CLEARMSG' || command === 'CLEARCHAT') {
    for (const row of [...messages.children]) {
      if (command === 'CLEARMSG' ? row.dataset.id === tags['target-msg-id'] :
          !body || row.dataset.login === body.toLowerCase()) row.remove();
    }
    return;
  }
  if (command !== 'PRIVMSG' && command !== 'USERNOTICE') return;
  const notice = command === 'USERNOTICE';
  const content = notice ? tags['system-msg'] : body;
  if (!content) return;
  const row = document.createElement('div');
  row.className = 'msg' + (notice ? ' notice' : '');
  row.dataset.id = tags.id || '';
  row.dataset.login = sender.split('!')[0].toLowerCase();
  const name = document.createElement('b');
  name.className = 'name';
  name.textContent = notice ? 'Channel event' : tags['display-name'] || row.dataset.login;
  row.append(name);
  if (notice) row.append(document.createTextNode(content));
  else appendEmotes(row, content, tags.emotes || '');
  messages.append(row);
  if (notice) {
    const eventId = tags['msg-id'] || '';
    if (/^sub|gift|anonsubgift/i.test(eventId)) {
      document.getElementById('last-sub').textContent = tags['display-name'] || row.dataset.login;
      showAlert(content);
    } else if (eventId === 'raid') showAlert(content);
  } else if (Number(tags.bits) > 0) {
    const cheer = `${tags['display-name'] || row.dataset.login} · ${tags.bits} Bits`;
    document.getElementById('last-cheer').textContent = cheer;
    showAlert(cheer);
  }
  while (messages.childElementCount > 1 && (messages.childElementCount > 12 || messages.scrollHeight > messages.clientHeight + 2)) messages.firstChild.remove();
}
function connect() {
  const socket = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
  socket.onopen = () => {
    socket.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
    socket.send('PASS SCHMOOPIIE');
    socket.send('NICK justinfan' + Math.floor(100000 + Math.random()*800000));
    socket.send('JOIN #' + channel);
  };
  socket.onmessage = event => event.data.trimEnd().split('\r\n').forEach(line => receive(line,socket));
  socket.onclose = () => {
    statusLine.textContent = 'Reconnecting to Twitch…';
    statusLine.classList.remove('connected');
    statusLine.classList.add('reconnecting');
    messages.replaceChildren();
    setTimeout(connect,retry);
    retry = Math.min(retry*2,30000);
  };
  socket.onerror = () => socket.close();
}
connect();
updateOverlay();
window.configureStreamOverlay = settings => {
  Object.assign(overlayConfig, settings);
  updateOverlay();
};
