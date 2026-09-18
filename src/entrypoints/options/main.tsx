import { render } from 'preact';
import { t } from '@/i18n';

function App() {
  return (
    <main>
      <h1>{t('extName')}</h1>
    </main>
  );
}

const root = document.getElementById('app');
if (root) render(<App />, root);
