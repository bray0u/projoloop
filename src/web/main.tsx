import './install';
import { createRoot } from 'react-dom/client';
import { PageNote } from './PageNote';
import './page.css';

void import('../renderer/main');

const note = document.getElementById('page-note');
if (note) {
  createRoot(note).render(<PageNote lookAt={note.dataset['look']} />);
}
