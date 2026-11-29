const channel = 'joshriceplays171723';
const messages = document.getElementById('messages');
const statusLine = document.getElementById('status');
let retry = 1000;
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
  if (command === '366') { retry = 1000; statusLine.textContent = 'Connected to Twitch'; return; }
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
  name.textContent = notice ? 'Channel event' : tags['display-name'] || row.dataset.login;
  row.append(name,document.createTextNode(content));
  messages.append(row);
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
    messages.replaceChildren();
    setTimeout(connect,retry);
    retry = Math.min(retry*2,30000);
  };
  socket.onerror = () => socket.close();
}
connect();
