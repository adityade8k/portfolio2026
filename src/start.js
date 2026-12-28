import './style.css';
import './cricketDetails.css';
import './timeline.css';

// The key graphics use real Univers metrics. Wait for both cuts before printing.
Promise.allSettled([400, 700].map(weight => document.fonts.load(weight + ' 32px UniversPortfolio')))
  .then(() => import('./main.js'));
