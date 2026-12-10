import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { REMOTE_ALIVE_EVENT } from '../domain/remote';
import '../renderer/styles/index.css';
import '../renderer/styles/views/remote.css';
import { laterBy } from '../renderer/display-frames';
import { createRemoteLink } from './remote-link';
import { RemotePage } from './RemotePage';
import { takeTokenOutOfAddress } from './take-token';

const token = takeTokenOutOfAddress(window.location, window.history);

const link = createRemoteLink({
  token,
  open(url, events) {
    const source = new EventSource(url);
    source.onmessage = (event: MessageEvent<string>) => {
      events.message(event.data);
    };
    source.addEventListener(REMOTE_ALIVE_EVENT, events.alive);
    source.onerror = events.error;
    return () => {
      source.close();
    };
  },
  post: (url, init) => fetch(url, init),
  later: laterBy,
});

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <RemotePage link={link} />
    </StrictMode>,
  );
}
