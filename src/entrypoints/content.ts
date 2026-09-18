import { defineContentScript } from 'wxt/utils/define-content-script';
import { HOST_MATCH_PATTERNS } from '@/adapters/hosts';

export default defineContentScript({
  matches: HOST_MATCH_PATTERNS,
  runAt: 'document_idle',
  main() {
    // Filled in by the content script step of docs/PLAN.md.
  },
});
