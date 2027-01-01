import { createRoot } from 'react-dom/client';
import { App } from '../App';
import { request } from '../components/request';
import styles from '../styles.css?inline';
import { runInbox } from './inbox/runner';
import { verifyInbox } from './inbox/verify';

const HOST_ID = 'fanpage-remarketing-root';

if (!document.getElementById(HOST_ID)) {
  const host = document.createElement('div');
  host.id = HOST_ID;
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = styles;
  const container = document.createElement('div');
  shadow.append(style, container);

  // Không để phím gõ trong sidebar kích hoạt phím tắt của Facebook.
  for (const type of ['keydown', 'keyup', 'keypress']) {
    host.addEventListener(type, (event) => event.stopPropagation());
  }

  document.documentElement.append(host);
  // Facebook là SPA, có thể dọn DOM: gắn lại nếu bị gỡ.
  new MutationObserver(() => {
    if (!host.isConnected) document.documentElement.append(host);
  }).observe(document.documentElement, { childList: true });

  request('inbox.loaded', location.href)
    .then((work) => {
      if (!work) return undefined;
      return 'runId' in work ? runInbox(work, request) : verifyInbox(work, request);
    })
    .catch((error: Error) => console.warn('Fanpage Remarketing:', error.message));
  createRoot(container).render(<App />);
}
